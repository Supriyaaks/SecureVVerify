const crypto = require("node:crypto");
const http = require("node:http");
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

const {
  loadContractAbis,
  TransactionManager,
  RegistryService,
  GovernanceService,
  EventHistoryService,
  Person3Adapter,
  IntegrationWorkflowService,
  types,
} = require("../src/services");

const { INTEGRATION_STATUSES, ERROR_CODES } = types;

function sha256Hex64(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function makeValidPerson3Output({
  registration_number = "KA01AB1234",
  masked_plate = "KA 01 •••• 1234",
  classification = "VALID_VEHICLE",
  verification_status = "VALID",
  correlation_id = "11111111-2222-4333-8444-555555555555",
  commitment_hash = sha256Hex64("SVV-COMMITMENT-v1|reg=KA01AB1234|nonce=abc|salt=xyz"),
  protected_identifier = sha256Hex64("hmac-protected-id-1"),
  session_nonce = "a1b2c3d4e5f60718293a4b5c6d7e8f90",
  is_consumed = true,
  expires_at = "2099-01-01T00:00:00Z",
  omitCommitment = false,
} = {}) {
  return {
    contract_version: "SVV-P3-P4-v1.0",
    person2_response: {
      registration_number,
      classification,
      verification_status,
      message: "Vehicle verification processed by Person 2.",
      timestamp: "2026-11-27T07:00:00+00:00",
      correlation_id,
    },
    masked_plate,
    proof_metadata: {
      protected_identifier: protected_identifier
        ? {
            protected_identifier,
            algorithm: "HMAC-SHA-256",
            domain_version: "SVV-VEHICLE-ID-v1",
          }
        : null,
      commitment: omitCommitment
        ? null
        : {
            commitment_hash,
            algorithm: "SHA-256",
            commitment_version: "SVV-COMMITMENT-v1",
            canonical_timestamp: "2026-11-27T07:00:00.000000Z",
            salt_hex: null,
          },
      nonce: session_nonce
        ? {
            session_nonce,
            is_consumed,
            created_at: "2026-11-27T06:59:00Z",
            expires_at,
            consumed_at: is_consumed ? "2026-11-27T07:00:00Z" : null,
          }
        : null,
      audit_encryption: {
        algorithm: "AES-256-GCM",
        iv: "00112233445566778899aabb",
        tag: "00112233445566778899aabbccddeeff",
        ciphertext: "deadbeefcafe",
        aad_present: true,
      },
    },
    blockchain_record: {
      confirmation_status: "PENDING",
      transaction_hash: null,
      block_number: null,
      contract_address: null,
      audit_record_reference: null,
      is_confirmed: false,
    },
  };
}

async function startMockPerson3Server(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

describe("Phase 6 — Person 3 Integration & End-to-End Workflow", function () {
  async function deployIntegrationFixture() {
    const [admin, proposer, approver1, approver2, approver3, outsider] =
      await ethers.getSigners();

    const Registry = await ethers.getContractFactory("VerificationProofRegistry");
    const registry = await Registry.deploy(admin.address);
    await registry.deploymentTransaction().wait(1);
    const registryAddress = await registry.getAddress();

    const Governance = await ethers.getContractFactory("MultisigGovernance");
    const governance = await Governance.deploy(
      admin.address,
      registryAddress,
      [approver1.address, approver2.address, approver3.address],
      3600
    );
    await governance.deploymentTransaction().wait(1);
    const governanceAddress = await governance.getAddress();

    await registry.connect(admin).setGovernanceContract(governanceAddress);
    await governance.connect(admin).grantRole(await governance.PROPOSER_ROLE(), proposer.address);

    const abis = loadContractAbis();
    const chainId = Number((await ethers.provider.getNetwork()).chainId);

    const transactionManager = new TransactionManager({
      provider: ethers.provider,
      expectedChainId: chainId,
      confirmations: 1,
      timeoutMs: 15000,
      interfaces: [registry.interface, governance.interface],
    });

    const registryService = new RegistryService({
      provider: ethers.provider,
      registryAddress,
      abi: abis.VerificationProofRegistry,
      expectedChainId: chainId,
      transactionManager,
    });

    const governanceService = new GovernanceService({
      provider: ethers.provider,
      governanceAddress,
      abi: abis.MultisigGovernance,
      expectedChainId: chainId,
      transactionManager,
      extraInterfaces: [registry.interface],
    });

    const eventHistoryService = new EventHistoryService({
      provider: ethers.provider,
      registryAddress,
      registryAbi: abis.VerificationProofRegistry,
      governanceAddress,
      governanceAbi: abis.MultisigGovernance,
    });

    return {
      admin,
      proposer,
      approver1,
      approver2,
      approver3,
      outsider,
      registry,
      governance,
      transactionManager,
      registryService,
      governanceService,
      eventHistoryService,
      chainId,
    };
  }

  describe("1. End-to-End Manual & OCR Integration via HTTP Adapter", function () {
    it("completes manual verification workflow via Person 3 HTTP API -> 2-of-3 multisig -> confirmed receipt without leaking raw plate", async function () {
      const fx = await deployIntegrationFixture();
      const rawPlate = "KA01AB1234";
      const expectedCommitmentHex = sha256Hex64("SVV-COMMITMENT-v1|manual|valid-plate");

      const mockServer = await startMockPerson3Server((req, res) => {
        if (req.method === "POST" && req.url === "/api/v1/privacy/verify/manual") {
          let body = "";
          req.on("data", (chunk) => (body += chunk));
          req.on("end", () => {
            const parsed = JSON.parse(body);
            expect(parsed.registration_number).to.equal(rawPlate);
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify(
                makeValidPerson3Output({
                  registration_number: rawPlate,
                  commitment_hash: expectedCommitmentHex,
                })
              )
            );
          });
          return;
        }
        res.writeHead(404);
        res.end();
      });

      try {
        const adapter = new Person3Adapter({ baseUrl: mockServer.baseUrl, timeoutMs: 5000 });
        const workflow = new IntegrationWorkflowService({
          person3Adapter: adapter,
          registryService: fx.registryService,
          governanceService: fx.governanceService,
          transactionManager: fx.transactionManager,
        });

        const observedStatuses = [];
        const result = await workflow.runManualVerificationWorkflow({
          registrationNumber: rawPlate,
          proposerSigner: fx.proposer,
          approver1Signer: fx.approver1,
          approver2Signer: fx.approver3,
          executorSigner: fx.approver3,
          onStatusChange: (ev) => observedStatuses.push(ev.blockchain_status),
        });

        expect(observedStatuses).to.include(INTEGRATION_STATUSES.TRANSACTION_SUBMITTED);
        expect(observedStatuses).to.include(INTEGRATION_STATUSES.AWAITING_APPROVALS);
        expect(observedStatuses).to.include(INTEGRATION_STATUSES.READY_FOR_EXECUTION);

        expect(result.blockchain_status).to.equal(INTEGRATION_STATUSES.CONFIRMED);
        expect(result.transaction_confirmed).to.equal(true);
        expect(result.commitment_hash).to.equal(`0x${expectedCommitmentHex}`);
        expect(result.approval_count).to.equal(2);
        expect(result.required_approvals).to.equal(2);
        expect(result.transaction_hash).to.match(/^0x[0-9a-fA-F]{64}$/);
        expect(result.block_number).to.be.a("number");
        expect(result.masked_plate).to.equal("KA 01 •••• 1234");
        expect(result.error_code).to.equal(null);

        // Exact commitment preserved on-chain
        const check = await fx.registryService.checkCommitment(
          result.verification_id,
          `0x${expectedCommitmentHex}`
        );
        expect(check.isValid).to.equal(true);

        // Privacy check: raw plate string or ASCII hex MUST NOT appear in tx data or events
        const tx = await ethers.provider.getTransaction(result.transaction_hash);
        const plateHex = Buffer.from(rawPlate, "utf8").toString("hex");
        expect(tx.data.toLowerCase()).to.not.include(plateHex);

        const auditEvents = await fx.eventHistoryService.queryAllAuditEvents({ fromBlock: 0 });
        const serializedEvents = JSON.stringify(auditEvents);
        expect(serializedEvents).to.not.include(rawPlate);
        expect(serializedEvents.toLowerCase()).to.not.include(plateHex);
      } finally {
        await mockServer.close();
      }
    });

    it("completes OCR verification workflow via /api/v1/privacy/verify/ocr", async function () {
      const fx = await deployIntegrationFixture();
      const ocrCommitmentHex = sha256Hex64("SVV-COMMITMENT-v1|ocr|mh12de9999");

      const mockServer = await startMockPerson3Server((req, res) => {
        if (req.method === "POST" && req.url === "/api/v1/privacy/verify/ocr") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              makeValidPerson3Output({
                registration_number: "MH12DE9999",
                masked_plate: "MH 12 •••• 9999",
                correlation_id: "22222222-3333-4444-8555-666666666666",
                commitment_hash: ocrCommitmentHex,
                session_nonce: "00112233445566778899aabbccddeeff",
              })
            )
          );
          return;
        }
        res.writeHead(404);
        res.end();
      });

      try {
        const adapter = new Person3Adapter({ baseUrl: mockServer.baseUrl, timeoutMs: 5000 });
        const workflow = new IntegrationWorkflowService({
          person3Adapter: adapter,
          registryService: fx.registryService,
          governanceService: fx.governanceService,
          transactionManager: fx.transactionManager,
        });

        const result = await workflow.runOcrVerificationWorkflow({
          registrationNumber: "MH12DE9999",
          confidenceScore: 0.96,
          imageId: "img-ocr-42",
          proposerSigner: fx.proposer,
          approver1Signer: fx.approver1,
          approver2Signer: fx.approver2,
        });

        expect(result.blockchain_status).to.equal(INTEGRATION_STATUSES.CONFIRMED);
        expect(result.transaction_confirmed).to.equal(true);
        expect(result.commitment_hash).to.equal(`0x${ocrCommitmentHex}`);
      } finally {
        await mockServer.close();
      }
    });
  });

  describe("2. Step-by-Step Multisig Enforcement & Separate Operations", function () {
    it("enforces PROPOSAL_PENDING -> AWAITING_APPROVALS (1 approval blocks execution) -> READY_FOR_EXECUTION -> CONFIRMED", async function () {
      const fx = await deployIntegrationFixture();
      const workflow = new IntegrationWorkflowService({
        registryService: fx.registryService,
        governanceService: fx.governanceService,
        transactionManager: fx.transactionManager,
      });

      const p3 = makeValidPerson3Output({
        correlation_id: "33333333-4444-4555-8666-777777777777",
        commitment_hash: sha256Hex64("step-by-step-commitment"),
      });

      // Step 1: Create proposal (0 approvals)
      const prop = await workflow.initiateRegistrationProposal({
        person3Output: p3,
        proposerSigner: fx.proposer,
      });
      expect(prop.blockchain_status).to.equal(INTEGRATION_STATUSES.PROPOSAL_PENDING);
      expect(prop.approval_count).to.equal(0);
      expect(prop.transaction_confirmed).to.equal(false);

      // Step 2: 1st approval -> AWAITING_APPROVALS
      const app1 = await workflow.submitApproval({
        proposalId: prop.proposal_id,
        operationHash: prop.operation_hash,
        approverSigner: fx.approver1,
      });
      expect(app1.blockchain_status).to.equal(INTEGRATION_STATUSES.AWAITING_APPROVALS);
      expect(app1.approval_count).to.equal(1);
      expect(app1.transaction_confirmed).to.equal(false);

      // Attempt premature execution with 1 approval -> MUST fail
      const earlyExec = await workflow.executeApprovedRegistration({
        proposalId: prop.proposal_id,
        operationHash: prop.operation_hash,
        verificationId: prop.verification_id,
        commitmentHash: prop.commitment_hash,
        executorSigner: fx.approver1,
      });
      expect(earlyExec.blockchain_status).to.equal(INTEGRATION_STATUSES.FAILED);
      expect(earlyExec.transaction_confirmed).to.equal(false);

      // Same approver cannot approve twice
      const dupApp = await workflow.submitApproval({
        proposalId: prop.proposal_id,
        operationHash: prop.operation_hash,
        approverSigner: fx.approver1,
      });
      expect(dupApp.blockchain_status).to.equal(INTEGRATION_STATUSES.FAILED);
      expect(dupApp.error_code).to.equal(ERROR_CODES.APPROVAL_REJECTED);

      // Step 3: 2nd distinct approval -> READY_FOR_EXECUTION
      const app2 = await workflow.submitApproval({
        proposalId: prop.proposal_id,
        operationHash: prop.operation_hash,
        approverSigner: fx.approver2,
      });
      expect(app2.blockchain_status).to.equal(INTEGRATION_STATUSES.READY_FOR_EXECUTION);
      expect(app2.approval_count).to.equal(2);
      expect(app2.transaction_confirmed).to.equal(false);

      // Step 4: Execute -> CONFIRMED
      const exec = await workflow.executeApprovedRegistration({
        proposalId: prop.proposal_id,
        operationHash: prop.operation_hash,
        verificationId: prop.verification_id,
        commitmentHash: prop.commitment_hash,
        executorSigner: fx.approver2,
      });
      expect(exec.blockchain_status).to.equal(INTEGRATION_STATUSES.CONFIRMED);
      expect(exec.transaction_confirmed).to.equal(true);
    });

    it("rejects using identical approver twice in runWorkflowFromPerson3Output", async function () {
      const fx = await deployIntegrationFixture();
      const workflow = new IntegrationWorkflowService({
        registryService: fx.registryService,
        governanceService: fx.governanceService,
        transactionManager: fx.transactionManager,
      });

      try {
        await workflow.runWorkflowFromPerson3Output({
          person3Output: makeValidPerson3Output(),
          proposerSigner: fx.proposer,
          approver1Signer: fx.approver1,
          approver2Signer: fx.approver1,
        });
        expect.fail("Should require distinct approver signers");
      } catch (err) {
        expect(err.code).to.equal(ERROR_CODES.APPROVAL_REJECTED);
      }
    });
  });

  describe("3. Eligibility, Malformed Payload & Duplicate Protection", function () {
    it("rejects ineligible Person 3 classifications (revoked, invalid, unregistered, OCR failed, system error) without touching blockchain", async function () {
      const fx = await deployIntegrationFixture();
      const workflow = new IntegrationWorkflowService({
        registryService: fx.registryService,
        governanceService: fx.governanceService,
        transactionManager: fx.transactionManager,
      });

      const ineligibleCases = [
        ["REVOKED_REGISTRATION", "INVALID", false],
        ["INVALID_REGISTRATION", "INVALID", false],
        ["UNREGISTERED_VEHICLE", "NOT_FOUND", false],
        ["OCR_EXTRACTION_FAILED", "ERROR", true],
        ["SYSTEM_ERROR", "ERROR", true],
        ["INVALID_STRUCTURE", "MALFORMED", true],
      ];

      for (const [classification, verification_status, omitCommitment] of ineligibleCases) {
        const res = await workflow.initiateRegistrationProposal({
          person3Output: makeValidPerson3Output({
            classification,
            verification_status,
            omitCommitment,
          }),
          proposerSigner: fx.proposer,
        });
        expect(res.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
        expect(res.transaction_confirmed).to.equal(false);
        expect(res.error_code).to.equal(ERROR_CODES.INELIGIBLE_VERIFICATION);
      }
    });

    it("rejects missing commitment, malformed commitment, zero commitment, unconsumed nonce, and expired nonce", async function () {
      const fx = await deployIntegrationFixture();
      const workflow = new IntegrationWorkflowService({
        registryService: fx.registryService,
        governanceService: fx.governanceService,
        transactionManager: fx.transactionManager,
      });

      const missingComm = await workflow.initiateRegistrationProposal({
        person3Output: makeValidPerson3Output({ omitCommitment: true }),
        proposerSigner: fx.proposer,
      });
      expect(missingComm.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
      expect(missingComm.error_code).to.equal(ERROR_CODES.MISSING_COMMITMENT);

      const zeroComm = await workflow.initiateRegistrationProposal({
        person3Output: makeValidPerson3Output({ commitment_hash: "0".repeat(64) }),
        proposerSigner: fx.proposer,
      });
      expect(zeroComm.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
      expect(zeroComm.error_code).to.equal(ERROR_CODES.INVALID_INPUT);

      const malformedComm = await workflow.initiateRegistrationProposal({
        person3Output: makeValidPerson3Output({ commitment_hash: "not-hex" }),
        proposerSigner: fx.proposer,
      });
      expect(malformedComm.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
      expect(malformedComm.error_code).to.equal(ERROR_CODES.PERSON3_INVALID_RESPONSE);

      const unconsumedNonce = await workflow.initiateRegistrationProposal({
        person3Output: makeValidPerson3Output({ is_consumed: false }),
        proposerSigner: fx.proposer,
      });
      expect(unconsumedNonce.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
      expect(unconsumedNonce.error_code).to.equal(ERROR_CODES.INELIGIBLE_VERIFICATION);

      const expiredNonce = await workflow.initiateRegistrationProposal({
        person3Output: makeValidPerson3Output({ expires_at: "2020-01-01T00:00:00Z" }),
        proposerSigner: fx.proposer,
      });
      expect(expiredNonce.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
      expect(expiredNonce.error_code).to.equal(ERROR_CODES.INELIGIBLE_VERIFICATION);
    });

    it("prevents duplicate proposals on retry and rejects duplicate verification after confirmation", async function () {
      const fx = await deployIntegrationFixture();
      const workflow = new IntegrationWorkflowService({
        registryService: fx.registryService,
        governanceService: fx.governanceService,
        transactionManager: fx.transactionManager,
      });

      const p3 = makeValidPerson3Output({
        correlation_id: "44444444-5555-4666-8777-888888888888",
        commitment_hash: sha256Hex64("dup-guard-commitment"),
      });

      const firstProp = await workflow.initiateRegistrationProposal({
        person3Output: p3,
        proposerSigner: fx.proposer,
      });
      expect(firstProp.blockchain_status).to.equal(INTEGRATION_STATUSES.PROPOSAL_PENDING);

      // Retrying initiateRegistrationProposal reuses existing active proposal instead of creating duplicate
      const retryProp = await workflow.initiateRegistrationProposal({
        person3Output: p3,
        proposerSigner: fx.proposer,
      });
      expect(retryProp.proposal_id).to.equal(firstProp.proposal_id);
      expect(retryProp.blockchain_status).to.equal(INTEGRATION_STATUSES.PROPOSAL_PENDING);

      // Complete 2-of-3 workflow
      const confirmed = await workflow.runWorkflowFromPerson3Output({
        person3Output: p3,
        proposerSigner: fx.proposer,
        approver1Signer: fx.approver1,
        approver2Signer: fx.approver2,
      });
      expect(confirmed.blockchain_status).to.equal(INTEGRATION_STATUSES.CONFIRMED);

      // Submitting the same verification again is rejected as DUPLICATE_VERIFICATION
      const dupAfter = await workflow.initiateRegistrationProposal({
        person3Output: p3,
        proposerSigner: fx.proposer,
      });
      expect(dupAfter.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
      expect(dupAfter.error_code).to.equal(ERROR_CODES.DUPLICATE_VERIFICATION);
    });
  });

  describe("4. Person 3 HTTP Failure Modes & Blockchain Failure Modes", function () {
    it("handles Person 3 unavailable and HTTP 502/504 errors cleanly", async function () {
      const fx = await deployIntegrationFixture();
      const unreachableAdapter = new Person3Adapter({
        baseUrl: "http://127.0.0.1:19998",
        timeoutMs: 400,
      });
      const wfUnavail = new IntegrationWorkflowService({
        person3Adapter: unreachableAdapter,
        registryService: fx.registryService,
        governanceService: fx.governanceService,
        transactionManager: fx.transactionManager,
      });

      const unavailRes = await wfUnavail.runManualVerificationWorkflow({
        registrationNumber: "KA01AB1234",
        proposerSigner: fx.proposer,
        approver1Signer: fx.approver1,
        approver2Signer: fx.approver2,
      });
      expect(unavailRes.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
      expect(unavailRes.error_code).to.equal(ERROR_CODES.PERSON3_UNAVAILABLE);

      const errServer = await startMockPerson3Server((_req, res) => {
        res.writeHead(504, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ detail: "Upstream Person 2 verification service timed out." }));
      });
      try {
        const httpErrAdapter = new Person3Adapter({ baseUrl: errServer.baseUrl, timeoutMs: 2000 });
        const wf504 = new IntegrationWorkflowService({
          person3Adapter: httpErrAdapter,
          registryService: fx.registryService,
          governanceService: fx.governanceService,
          transactionManager: fx.transactionManager,
        });
        const res504 = await wf504.runManualVerificationWorkflow({
          registrationNumber: "KA01AB1234",
          proposerSigner: fx.proposer,
          approver1Signer: fx.approver1,
          approver2Signer: fx.approver2,
        });
        expect(res504.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
        expect(res504.error_code).to.equal(ERROR_CODES.PERSON3_HTTP_ERROR);
      } finally {
        await errServer.close();
      }
    });

    it("handles Person 3 request timeout cleanly with PERSON3_TIMEOUT", async function () {
      const fx = await deployIntegrationFixture();
      const slowServer = await startMockPerson3Server((_req, res) => {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200);
            res.end("{}");
          }
        }, 500);
      });

      try {
        const slowAdapter = new Person3Adapter({ baseUrl: slowServer.baseUrl, timeoutMs: 80 });
        const workflow = new IntegrationWorkflowService({
          person3Adapter: slowAdapter,
          registryService: fx.registryService,
          governanceService: fx.governanceService,
          transactionManager: fx.transactionManager,
        });

        const timeoutRes = await workflow.runManualVerificationWorkflow({
          registrationNumber: "KA01AB1234",
          proposerSigner: fx.proposer,
          approver1Signer: fx.approver1,
          approver2Signer: fx.approver2,
        });
        expect(timeoutRes.blockchain_status).to.equal(INTEGRATION_STATUSES.NOT_SUBMITTED);
        expect(timeoutRes.error_code).to.equal(ERROR_CODES.PERSON3_TIMEOUT);
        expect(timeoutRes.transaction_confirmed).to.equal(false);
      } finally {
        await slowServer.close();
      }
    });

    it("handles expired proposal and blockchain RPC unavailability cleanly without confirming", async function () {
      const fx = await deployIntegrationFixture();
      const workflow = new IntegrationWorkflowService({
        registryService: fx.registryService,
        governanceService: fx.governanceService,
        transactionManager: fx.transactionManager,
      });

      const p3 = makeValidPerson3Output({
        correlation_id: "55555555-6666-4777-8888-999999999999",
        commitment_hash: sha256Hex64("expired-integration-commitment"),
      });

      const prop = await workflow.initiateRegistrationProposal({
        person3Output: p3,
        proposerSigner: fx.proposer,
      });
      await workflow.submitApproval({
        proposalId: prop.proposal_id,
        operationHash: prop.operation_hash,
        approverSigner: fx.approver1,
      });
      await workflow.submitApproval({
        proposalId: prop.proposal_id,
        operationHash: prop.operation_hash,
        approverSigner: fx.approver2,
      });

      await time.increase(3601);

      const expiredExec = await workflow.executeApprovedRegistration({
        proposalId: prop.proposal_id,
        operationHash: prop.operation_hash,
        verificationId: prop.verification_id,
        commitmentHash: prop.commitment_hash,
        executorSigner: fx.approver2,
      });
      expect(expiredExec.blockchain_status).to.equal(INTEGRATION_STATUSES.FAILED);
      expect(expiredExec.error_code).to.equal(ERROR_CODES.PROPOSAL_EXPIRED);
      expect(expiredExec.transaction_confirmed).to.equal(false);

      // Blockchain unavailable (wrong chainId / unreachable RPC)
      const brokenTxMgr = new TransactionManager({
        provider: ethers.provider,
        expectedChainId: fx.chainId + 999,
      });
      const brokenGovSvc = new GovernanceService({
        provider: ethers.provider,
        governanceAddress: await fx.governance.getAddress(),
        abi: loadContractAbis().MultisigGovernance,
        expectedChainId: fx.chainId + 999,
        transactionManager: brokenTxMgr,
      });
      const brokenWf = new IntegrationWorkflowService({
        registryService: fx.registryService,
        governanceService: brokenGovSvc,
        transactionManager: brokenTxMgr,
      });

      const wrongNetProp = await brokenWf.initiateRegistrationProposal({
        person3Output: makeValidPerson3Output({
          correlation_id: "66666666-7777-4888-8999-000000000000",
          commitment_hash: sha256Hex64("wrong-net-commitment"),
        }),
        proposerSigner: fx.proposer,
      });
      expect(wrongNetProp.blockchain_status).to.equal(INTEGRATION_STATUSES.FAILED);
      expect(wrongNetProp.error_code).to.equal(ERROR_CODES.WRONG_NETWORK);
      expect(wrongNetProp.transaction_confirmed).to.equal(false);
    });
  });
});
