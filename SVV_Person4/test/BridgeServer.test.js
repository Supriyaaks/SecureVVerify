const { expect } = require("chai");
const crypto = require("node:crypto");
const { ethers } = require("hardhat");
const {
  createBridgeServer,
} = require("../src/server/bridgeServer");
const {
  loadContractAbis,
} = require("../src/config/blockchainConfig");
const {
  RegistryService,
  GovernanceService,
  TransactionManager,
  IntegrationWorkflowService,
} = require("../src/services");

function makePerson3Sample({
  classification = "VALID_VEHICLE",
  verificationStatus = "VALID",
  commitmentHex = crypto.randomBytes(32).toString("hex"),
  nonceHex = crypto.randomBytes(16).toString("hex"),
  protectedIdHex = crypto.randomBytes(32).toString("hex"),
  correlationId = crypto.randomUUID(),
  registrationNumber = "[REDACTED]",
} = {}) {
  const ineligible = ["OCR_EXTRACTION_FAILED", "SYSTEM_ERROR", "DATABASE_UNAVAILABLE", "UNKNOWN_STATUS", "INVALID_STRUCTURE"].includes(classification);
  return {
    contract_version: "SVV-P3-P4-v1.0",
    person2_response: {
      registration_number: registrationNumber,
      classification,
      verification_status: verificationStatus,
      message: `Classification ${classification}`,
      timestamp: new Date().toISOString(),
      correlation_id: correlationId,
    },
    masked_plate: ineligible ? "UNAVAILABLE" : "KA 03 •••• 1234",
    proof_metadata: {
      protected_identifier: ineligible
        ? null
        : {
            protected_identifier: protectedIdHex,
            algorithm: "HMAC-SHA-256",
            domain_version: "SVV-VEHICLE-ID-v1",
          },
      commitment: ineligible
        ? null
        : {
            commitment_hash: commitmentHex,
            algorithm: "SHA-256",
            commitment_version: "SVV-COMMITMENT-v1",
            canonical_timestamp: new Date().toISOString(),
            salt_hex: null,
          },
      nonce: {
        session_nonce: nonceHex,
        is_consumed: true,
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 300000).toISOString(),
        consumed_at: new Date().toISOString(),
      },
      audit_encryption: null,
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

describe("Person 4 HTTP Bridge (Live Hardhat EVM Contracts)", function () {
  const BRIDGE_KEY = "test-bridge-secret-key-at-least-32-chars";
  let server;
  let baseUrl;
  let registryService;
  let governanceService;
  let registryAddress;
  let governanceAddress;
  let proposerSigner;
  let approver1;
  let approver2;
  let approver3;
  let approverSlotSigners;

  before(async function () {
    const signers = await ethers.getSigners();
    [proposerSigner, approver1, approver2, approver3] = signers;

    const RegistryFactory = await ethers.getContractFactory("VerificationProofRegistry");
    const registry = await RegistryFactory.deploy(proposerSigner.address);
    await registry.waitForDeployment();
    registryAddress = await registry.getAddress();

    const GovernanceFactory = await ethers.getContractFactory("MultisigGovernance");
    const governance = await GovernanceFactory.deploy(
      proposerSigner.address,
      registryAddress,
      [approver1.address, approver2.address, approver3.address],
      3600
    );
    await governance.waitForDeployment();
    governanceAddress = await governance.getAddress();

    const linkTx = await registry.connect(proposerSigner).setGovernanceContract(governanceAddress);
    await linkTx.wait(1);

    const abis = loadContractAbis();
    const provider = ethers.provider;
    const net = await provider.getNetwork();
    const txManager = new TransactionManager({
      provider,
      expectedChainId: Number(net.chainId),
      confirmations: 1,
      timeoutMs: 30000,
      interfaces: [registry.interface, governance.interface],
    });
    registryService = new RegistryService({
      provider,
      registryAddress,
      abi: abis.VerificationProofRegistry,
      expectedChainId: Number(net.chainId),
      transactionManager: txManager,
    });
    governanceService = new GovernanceService({
      provider,
      governanceAddress,
      abi: abis.MultisigGovernance,
      expectedChainId: Number(net.chainId),
      transactionManager: txManager,
      extraInterfaces: [registry.interface],
    });

    const integrationWorkflow = new IntegrationWorkflowService({
      registryService,
      governanceService,
      transactionManager: txManager,
    });

    approverSlotSigners = new Map([
      [1, approver1],
      [2, approver2],
      [3, approver3],
    ]);

    server = createBridgeServer({
      apiKey: BRIDGE_KEY,
      getRuntimeContext: async () => ({
        chainId: Number(net.chainId),
        registryAddress,
        governanceAddress,
        registryService,
        governanceService,
        integrationWorkflow,
        proposerSigner,
        executorSigner: proposerSigner,
        approverSlotSigners,
        expectedEnvAddresses: {},
      }),
    });

    await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async function () {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("exposes /health and /ready with contract alignment", async function () {
    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).to.equal(200);
    const healthJson = await healthRes.json();
    expect(healthJson.status).to.equal("healthy");

    const readyRes = await fetch(`${baseUrl}/ready`);
    expect(readyRes.status).to.equal(200);
    const readyJson = await readyRes.json();
    expect(readyJson.status).to.equal("ready");
    expect(readyJson.contract_aligned).to.equal(true);
    expect(readyJson.required_approvals).to.equal(2);
  });

  it("rejects missing or invalid bridge API key", async function () {
    const rMissing = await fetch(`${baseUrl}/api/v1/blockchain/governance/approvers`);
    expect(rMissing.status).to.equal(401);

    const rInvalid = await fetch(`${baseUrl}/api/v1/blockchain/governance/approvers`, {
      headers: { "X-Bridge-API-Key": "wrong-key" },
    });
    expect(rInvalid.status).to.equal(403);
  });

  it("refuses unredacted raw registration numbers as bridge input", async function () {
    const payload = makePerson3Sample({ registrationNumber: "KA03AB1234" });
    const res = await fetch(`${baseUrl}/api/v1/blockchain/proposals/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bridge-API-Key": BRIDGE_KEY,
      },
      body: JSON.stringify({ person3_output: payload }),
    });
    expect(res.status).to.equal(422);
    const body = await res.json();
    expect(body.detail).to.include("redacted");
  });

  it("refuses ineligible Person 3 responses with NOT_SUBMITTED", async function () {
    const payload = makePerson3Sample({
      classification: "REVOKED_REGISTRATION",
      verificationStatus: "INVALID",
    });
    const res = await fetch(`${baseUrl}/api/v1/blockchain/proposals/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bridge-API-Key": BRIDGE_KEY,
      },
      body: JSON.stringify({ person3_output: payload }),
    });
    expect(res.status).to.equal(200);
    const body = await res.json();
    expect(body.blockchain_status).to.equal("NOT_SUBMITTED");
    expect(body.error_code).to.equal("INELIGIBLE_VERIFICATION");
    expect(body.transaction_confirmed).to.equal(false);
  });

  it("enforces proposal creation, duplicate rejection, 1-of-3 execute block, 2-of-3 execution, exact commitment & read-back", async function () {
    const rawCommitmentHex = crypto.randomBytes(32).toString("hex");
    const p3 = makePerson3Sample({ commitmentHex: rawCommitmentHex });

    // 1. Register proposal ONLY (PROPOSAL_PENDING, 0 approvals)
    const regRes = await fetch(`${baseUrl}/api/v1/blockchain/proposals/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bridge-API-Key": BRIDGE_KEY,
      },
      body: JSON.stringify({ person3_output: p3 }),
    });
    expect(regRes.status).to.equal(200);
    const reg = await regRes.json();
    expect(reg.blockchain_status).to.equal("PROPOSAL_PENDING");
    expect(reg.approval_count).to.equal(0);
    expect(reg.required_approvals).to.equal(2);
    expect(reg.transaction_confirmed).to.equal(false);
    expect(reg.commitment_hash).to.equal(`0x${rawCommitmentHex}`);

    // 2. Approval 1 (slot 1) -> AWAITING_APPROVALS
    const app1Res = await fetch(
      `${baseUrl}/api/v1/blockchain/proposals/${reg.proposal_id}/approve`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Bridge-API-Key": BRIDGE_KEY,
        },
        body: JSON.stringify({
          operation_hash: reg.operation_hash,
          approver_slot: 1,
          expected_wallet_address: approver1.address,
          gateway_user_id: "user-app-1",
        }),
      }
    );
    expect(app1Res.status).to.equal(200);
    const app1 = await app1Res.json();
    expect(app1.blockchain_status).to.equal("AWAITING_APPROVALS");
    expect(app1.approval_count).to.equal(1);
    expect(app1.transaction_confirmed).to.equal(false);

    // 3. Duplicate approval by slot 1 -> 409 Conflict
    const dupRes = await fetch(
      `${baseUrl}/api/v1/blockchain/proposals/${reg.proposal_id}/approve`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Bridge-API-Key": BRIDGE_KEY,
        },
        body: JSON.stringify({
          operation_hash: reg.operation_hash,
          approver_slot: 1,
          expected_wallet_address: approver1.address,
          gateway_user_id: "user-app-1",
        }),
      }
    );
    expect(dupRes.status).to.equal(409);

    // 4. Execute with only 1 approval -> 409 blocked
    const earlyExec = await fetch(
      `${baseUrl}/api/v1/blockchain/proposals/${reg.proposal_id}/execute`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Bridge-API-Key": BRIDGE_KEY,
        },
        body: JSON.stringify({
          operation_hash: reg.operation_hash,
          verification_id: reg.verification_id,
          commitment_hash: reg.commitment_hash,
        }),
      }
    );
    expect(earlyExec.status).to.equal(409);

    // 5. Approval 2 by distinct approver (slot 2) -> READY_FOR_EXECUTION (still not confirmed yet!)
    const app2Res = await fetch(
      `${baseUrl}/api/v1/blockchain/proposals/${reg.proposal_id}/approve`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Bridge-API-Key": BRIDGE_KEY,
        },
        body: JSON.stringify({
          operation_hash: reg.operation_hash,
          approver_slot: 2,
          expected_wallet_address: approver2.address,
          gateway_user_id: "user-app-2",
        }),
      }
    );
    expect(app2Res.status).to.equal(200);
    const app2 = await app2Res.json();
    expect(app2.blockchain_status).to.equal("READY_FOR_EXECUTION");
    expect(app2.approval_count).to.equal(2);
    expect(app2.transaction_confirmed).to.equal(false);

    // 6. Execute approved proposal -> CONFIRMED with receipt & registry read-back
    const execRes = await fetch(
      `${baseUrl}/api/v1/blockchain/proposals/${reg.proposal_id}/execute`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Bridge-API-Key": BRIDGE_KEY,
        },
        body: JSON.stringify({
          operation_hash: reg.operation_hash,
          verification_id: reg.verification_id,
          commitment_hash: reg.commitment_hash,
        }),
      }
    );
    expect(execRes.status).to.equal(200);
    const executed = await execRes.json();
    expect(executed.blockchain_status).to.equal("CONFIRMED");
    expect(executed.transaction_confirmed).to.equal(true);
    expect(executed.transaction_hash).to.match(/^0x[0-9a-f]{64}$/i);
    expect(executed.block_number).to.be.a("number");

    // 7. Read back anchored proof directly from registry
    const proofRes = await fetch(
      `${baseUrl}/api/v1/blockchain/proofs/${reg.verification_id}?commitment=${reg.commitment_hash}`,
      { headers: { "X-Bridge-API-Key": BRIDGE_KEY } }
    );
    expect(proofRes.status).to.equal(200);
    const proof = await proofRes.json();
    expect(proof.exists).to.equal(true);
    expect(proof.commitment_hash).to.equal(`0x${rawCommitmentHex}`);
    expect(proof.commitment_check.matches).to.equal(true);
    expect(proof.commitment_check.isValid).to.equal(true);
    expect(proof.revoked).to.equal(false);
  });
});
