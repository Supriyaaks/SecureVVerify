const crypto = require("node:crypto");
const EventEmitter = require("node:events");
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

const {
  loadBlockchainConfig,
  loadContractAbis,
  providerService,
  TransactionManager,
  classifyEthersError,
  RegistryService,
  GovernanceService,
  EventHistoryService,
  validation,
  types,
} = require("../src/services");

const { TX_STATES, ERROR_CODES, BlockchainServiceError } = types;

function makeId(label) {
  return ethers.keccak256(ethers.toUtf8Bytes(label));
}

function makeSha256(preimage) {
  return "0x" + crypto.createHash("sha256").update(preimage).digest("hex");
}

describe("Phase 4 — Off-Chain Ethers.js Services", function () {
  async function deployServicesFixture() {
    const [admin, proposer, verifier, approver1, approver2, approver3, outsider] =
      await ethers.getSigners();

    const Registry = await ethers.getContractFactory("VerificationProofRegistry");
    const registryContract = await Registry.deploy(admin.address);
    await registryContract.deploymentTransaction().wait(1);
    const registryAddress = await registryContract.getAddress();

    const Governance = await ethers.getContractFactory("MultisigGovernance");
    const governanceContract = await Governance.deploy(
      admin.address,
      registryAddress,
      [approver1.address, approver2.address, approver3.address],
      3600
    );
    await governanceContract.deploymentTransaction().wait(1);
    const governanceAddress = await governanceContract.getAddress();

    await registryContract.connect(admin).setGovernanceContract(governanceAddress);
    await registryContract
      .connect(admin)
      .grantRole(await registryContract.VERIFIER_ROLE(), verifier.address);
    await governanceContract
      .connect(admin)
      .grantRole(await governanceContract.PROPOSER_ROLE(), proposer.address);

    const abis = loadContractAbis();
    const network = await ethers.provider.getNetwork();
    const chainId = Number(network.chainId);

    const transactionManager = new TransactionManager({
      provider: ethers.provider,
      expectedChainId: chainId,
      confirmations: 1,
      timeoutMs: 15000,
      interfaces: [registryContract.interface, governanceContract.interface],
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
    });

    const eventHistoryService = new EventHistoryService({
      provider: ethers.provider,
      registryAddress,
      registryAbi: abis.VerificationProofRegistry,
      governanceAddress,
      governanceAbi: abis.MultisigGovernance,
      defaultFromBlock: 0,
    });

    return {
      admin,
      proposer,
      verifier,
      approver1,
      approver2,
      approver3,
      outsider,
      registryAddress,
      governanceAddress,
      abis,
      chainId,
      transactionManager,
      registryService,
      governanceService,
      eventHistoryService,
    };
  }

  describe("1. Configuration & Input Validation", function () {
    it("loads valid configuration and compiled ABIs from artifacts", function () {
      const fakeAddress1 = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
      const fakeAddress2 = "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512";

      const cfg = loadBlockchainConfig(
        {
          rpcUrl: "http://127.0.0.1:8545",
          chainId: 31337,
          registryAddress: fakeAddress1,
          governanceAddress: fakeAddress2,
          txConfirmations: 2,
          txTimeoutMs: 30000,
          eventFromBlock: 0,
        },
        {}
      );

      expect(cfg.rpcUrl).to.equal("http://127.0.0.1:8545");
      expect(cfg.chainId).to.equal(31337);
      expect(cfg.registryAddress).to.equal(ethers.getAddress(fakeAddress1));
      expect(cfg.governanceAddress).to.equal(ethers.getAddress(fakeAddress2));
      expect(cfg.txConfirmations).to.equal(2);
      expect(cfg.txTimeoutMs).to.equal(30000);
      expect(cfg.abis.VerificationProofRegistry).to.be.an("array").and.not.be.empty;
      expect(cfg.abis.MultisigGovernance).to.be.an("array").and.not.be.empty;
    });

    it("rejects missing or invalid environment configuration", function () {
      expect(() => loadBlockchainConfig({}, {})).to.throw(BlockchainServiceError);

      try {
        loadBlockchainConfig({ rpcUrl: "not-a-url", chainId: 31337 }, {});
        expect.fail("Should have thrown INVALID_CONFIG");
      } catch (err) {
        expect(err.code).to.equal(ERROR_CODES.INVALID_CONFIG);
      }

      try {
        loadBlockchainConfig(
          {
            rpcUrl: "http://127.0.0.1:8545",
            chainId: 31337,
            registryAddress: ethers.ZeroAddress,
            governanceAddress: "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512",
          },
          {}
        );
        expect.fail("Should have thrown INVALID_CONFIG for zero registry address");
      } catch (err) {
        expect(err.code).to.equal(ERROR_CODES.INVALID_CONFIG);
      }
    });

    it("strictly validates bytes32, addresses, proposalId, txHash, and reasonCode without silent conversion", function () {
      expect(() => validation.assertValidBytes32("ABC123", "verificationId")).to.throw(
        BlockchainServiceError
      );
      expect(() => validation.assertValidBytes32(ethers.ZeroHash, "verificationId")).to.throw(
        BlockchainServiceError
      );
      expect(() => validation.assertValidAddress("0x123", "registry")).to.throw(
        BlockchainServiceError
      );
      expect(() => validation.assertValidAddress(ethers.ZeroAddress, "registry")).to.throw(
        BlockchainServiceError
      );
      expect(() => validation.assertValidProposalId("0xdeadbeef")).to.throw(
        BlockchainServiceError
      );
      expect(() => validation.assertValidTxHash("0x00")).to.throw(BlockchainServiceError);
      expect(() => validation.assertValidReasonCode(256)).to.throw(BlockchainServiceError);
      expect(() => validation.assertValidReasonCode(-1)).to.throw(BlockchainServiceError);
      expect(validation.assertValidReasonCode(12)).to.equal(12);
    });
  });

  describe("2. Provider Initialization, Network Checks & Wallet Handling", function () {
    it("creates JsonRpcProvider and rejects invalid RPC URLs", function () {
      const provider = providerService.createJsonRpcProvider("http://127.0.0.1:8545");
      expect(provider).to.be.an("object");
      provider.destroy();

      expect(() => providerService.createJsonRpcProvider("ftp://127.0.0.1:8545")).to.throw(
        BlockchainServiceError
      );
    });

    it("validates matching chain ID and rejects wrong chain ID", async function () {
      const { chainId } = await deployServicesFixture();
      const status = await providerService.checkConnectivity(ethers.provider, chainId);
      expect(status.connected).to.equal(true);
      expect(status.chainId).to.equal(chainId);

      try {
        await providerService.validateNetwork(ethers.provider, 999999);
        expect.fail("Should have rejected wrong chain ID");
      } catch (err) {
        expect(err).to.be.instanceOf(BlockchainServiceError);
        expect(err.code).to.equal(ERROR_CODES.WRONG_NETWORK);
      }
    });

    it("handles unreachable RPC provider cleanly with RPC_ERROR or TIMEOUT", async function () {
      const unreachable = providerService.createJsonRpcProvider("http://127.0.0.1:19999");
      try {
        await providerService.validateNetwork(unreachable, 31337, 400);
        expect.fail("Expected unreachable RPC failure");
      } catch (err) {
        expect(err).to.be.instanceOf(BlockchainServiceError);
        expect([ERROR_CODES.RPC_ERROR, ERROR_CODES.TIMEOUT]).to.include(err.code);
      } finally {
        unreachable.destroy();
      }
    });

    it("creates wallet signer without leaking private key and rejects read-only provider for signed contract", async function () {
      const wallet = ethers.Wallet.createRandom();
      const signer = providerService.createSignerFromPrivateKey(wallet.privateKey, ethers.provider);
      expect(await providerService.getWalletAddress(signer)).to.equal(wallet.address);

      const { registryAddress, abis } = await deployServicesFixture();
      const readOnly = providerService.getReadOnlyContract(
        registryAddress,
        abis.VerificationProofRegistry,
        ethers.provider
      );
      expect(await readOnly.totalProofs()).to.equal(0n);

      expect(() =>
        providerService.getSignedContract(
          registryAddress,
          abis.VerificationProofRegistry,
          ethers.provider
        )
      ).to.throw(BlockchainServiceError);
    });
  });

  describe("3. RegistryService Operations", function () {
    it("registers, retrieves, checks, and verifies proofs with confirmed receipts", async function () {
      const { registryService, verifier, outsider, governanceAddress } =
        await deployServicesFixture();

      const verificationId = makeId("P4-REG-01");
      const rawBytes = ethers.toUtf8Bytes("masked|p4-nonce-1|approved");
      const commitmentHash = makeSha256(rawBytes);

      const shaFromContract = await registryService.computeSha256(rawBytes);
      expect(shaFromContract).to.equal(commitmentHash);
      expect(await registryService.getGovernanceContract()).to.equal(governanceAddress);
      expect(await registryService.proofExists(verificationId)).to.equal(false);

      const observedStates = [];
      const regResult = await registryService.registerProof(
        verifier,
        verificationId,
        commitmentHash,
        { onSubmitted: (info) => observedStates.push(info.state) }
      );

      expect(observedStates).to.deep.equal([TX_STATES.SUBMITTED]);
      expect(regResult.success).to.equal(true);
      expect(regResult.confirmed).to.equal(true);
      expect(regResult.state).to.equal(TX_STATES.CONFIRMED);
      expect(regResult.txHash).to.match(/^0x[0-9a-fA-F]{64}$/);
      expect(regResult.blockNumber).to.be.a("number");

      expect(await registryService.proofExists(verificationId)).to.equal(true);
      expect(await registryService.isCommitmentRegistered(commitmentHash)).to.equal(true);
      expect(await registryService.isRevoked(verificationId)).to.equal(false);

      const proof = await registryService.getProof(verificationId);
      expect(proof.commitmentHash).to.equal(commitmentHash);
      expect(proof.submittedBy).to.equal(verifier.address);

      const checkOk = await registryService.checkCommitment(verificationId, commitmentHash);
      expect(checkOk).to.deep.include({ matches: true, revoked: false, isValid: true });

      const verifyTx = await registryService.verifyProof(
        outsider,
        verificationId,
        commitmentHash
      );
      expect(verifyTx.success).to.equal(true);
      expect(verifyTx.confirmed).to.equal(true);
      expect(verifyTx.verificationOutcome).to.include({
        commitmentMatches: true,
        revoked: false,
        isValid: true,
      });
    });

    it("returns structured failure when unauthorized signer attempts registerProof", async function () {
      const { registryService, outsider } = await deployServicesFixture();
      const result = await registryService.registerProof(
        outsider,
        makeId("P4-REG-UNAUTH"),
        makeSha256("unauth")
      );

      expect(result.success).to.equal(false);
      expect(result.confirmed).to.equal(false);
      expect(result.state).to.equal(TX_STATES.FAILED);
      expect(result.error.code).to.equal(ERROR_CODES.TX_REVERTED);
      expect(result.error.message).to.include("UnauthorizedCaller");
    });
  });

  describe("4. GovernanceService Operations (2-of-3 Lifecycle)", function () {
    it("creates revocation proposal, blocks 1-approval execution, and executes after 2 distinct approvals", async function () {
      const {
        registryService,
        governanceService,
        verifier,
        proposer,
        approver1,
        approver2,
        approver3,
      } = await deployServicesFixture();

      const approvers = await governanceService.getApprovers();
      expect(approvers).to.deep.equal([approver1.address, approver2.address, approver3.address]);
      expect(await governanceService.getApprovalThreshold()).to.equal(2);
      expect(await governanceService.isApprover(approver1.address)).to.equal(true);

      const verificationId = makeId("P4-GOV-REV-01");
      const commitmentHash = makeSha256("p4-gov-revoke");
      await registryService.registerProof(verifier, verificationId, commitmentHash);

      const nonce = makeId("p4-rev-nonce-1");
      const propRes = await governanceService.proposeProofRevocation(
        proposer,
        verificationId,
        7,
        nonce
      );
      expect(propRes.success).to.equal(true);
      expect(propRes.confirmed).to.equal(true);

      let proposal = await governanceService.getProposal(propRes.proposalId);
      expect(proposal.state).to.equal("PENDING");
      expect(proposal.approvalCount).to.equal(0);

      // First approval -> count = 1, not ready, execution blocked
      const app1 = await governanceService.approveProposal(
        approver1,
        propRes.proposalId,
        propRes.operationHash
      );
      expect(app1.success).to.equal(true);
      expect(await governanceService.getApprovalCount(propRes.proposalId)).to.equal(1);
      expect(await governanceService.hasApproverApproved(propRes.proposalId, approver1.address)).to.equal(true);
      expect(await governanceService.isProposalReady(propRes.proposalId)).to.equal(false);

      const earlyExec = await governanceService.executeProposal(
        approver1,
        propRes.proposalId,
        propRes.operationHash,
        { idempotencyKey: "early-exec-attempt" }
      );
      expect(earlyExec.success).to.equal(false);
      expect(earlyExec.confirmed).to.equal(false);
      expect(earlyExec.error.code).to.equal(ERROR_CODES.TX_REVERTED);
      expect(earlyExec.error.message).to.include("InsufficientApprovals");

      // Second distinct approval -> ready -> execute
      const app2 = await governanceService.approveProposal(
        approver2,
        propRes.proposalId,
        propRes.operationHash
      );
      expect(app2.success).to.equal(true);
      expect(await governanceService.isProposalReady(propRes.proposalId)).to.equal(true);

      const execRes = await governanceService.executeProposal(
        approver2,
        propRes.proposalId,
        propRes.operationHash
      );
      expect(execRes.success).to.equal(true);
      expect(execRes.confirmed).to.equal(true);
      expect(execRes.state).to.equal(TX_STATES.CONFIRMED);

      proposal = await governanceService.getProposal(propRes.proposalId);
      expect(proposal.state).to.equal("EXECUTED");
      expect(await registryService.isRevoked(verificationId)).to.equal(true);
    });

    it("supports cancelling and expiring proposals via GovernanceService", async function () {
      const { governanceService, proposer } = await deployServicesFixture();

      // Cancel flow
      const cancelResProp = await governanceService.proposeProofRegistration(
        proposer,
        makeId("P4-GOV-CANCEL"),
        makeSha256("p4-cancel"),
        makeId("n-p4-cancel")
      );
      const cancelTx = await governanceService.cancelProposal(proposer, cancelResProp.proposalId);
      expect(cancelTx.success).to.equal(true);
      expect((await governanceService.getProposal(cancelResProp.proposalId)).state).to.equal(
        "CANCELLED"
      );

      // Expiry flow
      const expResProp = await governanceService.proposeProofRegistration(
        proposer,
        makeId("P4-GOV-EXP"),
        makeSha256("p4-exp"),
        makeId("n-p4-exp")
      );
      const duration = await governanceService.getExpiryDuration();
      await time.increase(duration + 1);

      const markTx = await governanceService.markExpired(proposer, expResProp.proposalId);
      expect(markTx.success).to.equal(true);
      expect((await governanceService.getProposal(expResProp.proposalId)).state).to.equal(
        "EXPIRED"
      );
    });
  });

  describe("5. TransactionManager Lifecycle, Receipt Validation & Failure Handling", function () {
    it("never marks a tx CONFIRMED when receipt status is 0, and detects timeout / duplicate / insufficient funds / nonce errors", async function () {
      const { transactionManager, chainId } = await deployServicesFixture();

      // 1. Receipt status === 0 must return FAILED (TX_REVERTED)
      const revertedResult = await transactionManager.submitAndConfirm({
        sendTx: async () => ({
          hash: makeId("reverted-tx"),
          wait: async () => ({ hash: makeId("reverted-tx"), status: 0, blockNumber: 42 }),
        }),
      });
      expect(revertedResult.success).to.equal(false);
      expect(revertedResult.confirmed).to.equal(false);
      expect(revertedResult.state).to.equal(TX_STATES.FAILED);
      expect(revertedResult.error.code).to.equal(ERROR_CODES.TX_REVERTED);

      // 2. Timeout waiting for receipt must return FAILED (TIMEOUT)
      const timeoutResult = await transactionManager.submitAndConfirm({
        timeoutMs: 60,
        sendTx: async () => ({
          hash: makeId("slow-tx"),
          wait: () => new Promise(() => {}),
        }),
      });
      expect(timeoutResult.success).to.equal(false);
      expect(timeoutResult.confirmed).to.equal(false);
      expect(timeoutResult.state).to.equal(TX_STATES.FAILED);
      expect(timeoutResult.txHash).to.equal(makeId("slow-tx"));
      expect(timeoutResult.error.code).to.equal(ERROR_CODES.TIMEOUT);

      // 3. Duplicate submission prevention via idempotencyKey
      const firstOk = await transactionManager.submitAndConfirm({
        idempotencyKey: "dup-guard-1",
        sendTx: async () => ({
          hash: makeId("ok-tx-1"),
          wait: async () => ({ hash: makeId("ok-tx-1"), status: 1, blockNumber: 10, gasUsed: 21000n }),
        }),
      });
      expect(firstOk.confirmed).to.equal(true);

      const dupBlocked = await transactionManager.submitAndConfirm({
        idempotencyKey: "dup-guard-1",
        sendTx: async () => ({
          hash: makeId("ok-tx-2"),
          wait: async () => ({ hash: makeId("ok-tx-2"), status: 1, blockNumber: 11 }),
        }),
      });
      expect(dupBlocked.success).to.equal(false);
      expect(dupBlocked.error.code).to.equal(ERROR_CODES.DUPLICATE_SUBMISSION);

      // 4. Error classification for INSUFFICIENT_FUNDS, NONCE_EXPIRED, and wrong network
      expect(
        classifyEthersError({ code: "INSUFFICIENT_FUNDS", message: "insufficient funds" }).code
      ).to.equal(ERROR_CODES.INSUFFICIENT_FUNDS);
      expect(
        classifyEthersError({ code: "NONCE_EXPIRED", message: "nonce too low" }).code
      ).to.equal(ERROR_CODES.NONCE_ERROR);

      const wrongNetMgr = new TransactionManager({
        provider: ethers.provider,
        expectedChainId: chainId + 1,
      });
      const wrongNetResult = await wrongNetMgr.submitAndConfirm({
        sendTx: async () => ({ hash: makeId("never-sent"), wait: async () => null }),
      });
      expect(wrongNetResult.success).to.equal(false);
      expect(wrongNetResult.error.code).to.equal(ERROR_CODES.WRONG_NETWORK);
    });

    it("checks confirmed vs pending transaction receipt status via getTransactionStatus", async function () {
      const { transactionManager, registryService, verifier } = await deployServicesFixture();
      const res = await registryService.registerProof(
        verifier,
        makeId("P4-TX-STATUS"),
        makeSha256("tx-status")
      );

      const confirmed = await transactionManager.getTransactionStatus(res.txHash);
      expect(confirmed.state).to.equal(TX_STATES.CONFIRMED);
      expect(confirmed.confirmed).to.equal(true);
      expect(confirmed.status).to.equal(1);

      const unknown = await transactionManager.getTransactionStatus(makeId("unknown-tx-hash"));
      expect(unknown.state).to.equal(TX_STATES.PENDING);
      expect(unknown.confirmed).to.equal(false);
    });
  });

  describe("6. EventHistoryService Queries, Deduplication & Disconnect Handling", function () {
    it("queries historical Registry and Governance events and deduplicates duplicate logs", async function () {
      const {
        registryService,
        governanceService,
        eventHistoryService,
        verifier,
        proposer,
        approver1,
        approver2,
      } = await deployServicesFixture();

      const verificationId = makeId("P4-EV-01");
      const commitmentHash = makeSha256("p4-event-history");
      await registryService.registerProof(verifier, verificationId, commitmentHash);
      await registryService.verifyProof(verifier, verificationId, commitmentHash);

      const prop = await governanceService.proposeProofRevocation(
        proposer,
        verificationId,
        3,
        makeId("n-p4-ev")
      );
      await governanceService.approveProposal(approver1, prop.proposalId, prop.operationHash);
      await governanceService.approveProposal(approver2, prop.proposalId, prop.operationHash);
      await governanceService.executeProposal(approver2, prop.proposalId, prop.operationHash);

      const regEvents = await eventHistoryService.queryRegistryEvents({
        verificationId,
        fromBlock: 0,
      });
      const regNames = regEvents.map((e) => e.eventName);
      expect(regNames).to.include("ProofRegistered");
      expect(regNames).to.include("ProofVerified");
      expect(regNames).to.include("ProofRevoked");

      const govEvents = await eventHistoryService.queryGovernanceEvents({
        proposalId: prop.proposalId,
        fromBlock: 0,
      });
      const govNames = govEvents.map((e) => e.eventName);
      expect(govNames).to.include("ProposalCreated");
      expect(govNames).to.include("ApprovalReceived");
      expect(govNames).to.include("ProposalReadyForExecution");
      expect(govNames).to.include("ProposalExecuted");

      const all = await eventHistoryService.queryAllAuditEvents({ fromBlock: 0 });
      expect(all.length).to.be.gte(regEvents.length + govEvents.length);

      // Deduplication check
      const duplicated = eventHistoryService.deduplicateAndSort([...regEvents, ...regEvents]);
      expect(duplicated.length).to.equal(regEvents.length);

      // Reject unknown/invented event names
      try {
        await eventHistoryService.queryRegistryEvents({ eventNames: ["NonExistentEvent"] });
        expect.fail("Should reject unknown event name");
      } catch (err) {
        expect(err.code).to.equal(ERROR_CODES.INVALID_INPUT);
      }
    });

    it("deduplicates live events and surfaces provider error/disconnection callbacks", async function () {
      const { registryAddress, governanceAddress, abis } = await deployServicesFixture();
      const fakeProvider = new EventEmitter();
      fakeProvider.call = async () => "0x";
      fakeProvider.getNetwork = async () => ({ chainId: 31337n, name: "hardhat" });

      const svc = new EventHistoryService({
        provider: fakeProvider,
        registryAddress,
        registryAbi: abis.VerificationProofRegistry,
        governanceAddress,
        governanceAbi: abis.MultisigGovernance,
      });

      const received = [];
      const errors = [];
      const unsubscribe = svc.subscribeEvents({
        onEvent: (ev) => received.push(ev),
        onError: (err) => errors.push(err),
        registryEvents: ["ProofRegistered"],
        governanceEvents: [],
      });

      // Dispatch the exact same transactionHash + logIndex twice to verify live deduplication
      const vId = makeId("P4-LIVE-1");
      const comm = makeSha256("live-1");
      const samplePayload = {
        log: {
          transactionHash: makeId("live-tx"),
          index: 0,
          blockNumber: 12,
          transactionIndex: 0,
        },
        args: [vId, comm, ethers.ZeroAddress, 1000n],
      };

      const firstAccepted = svc._dispatchLiveEvent(
        "VerificationProofRegistry",
        svc.registryContract,
        "ProofRegistered",
        samplePayload,
        samplePayload.args,
        (ev) => received.push(ev)
      );
      const secondAccepted = svc._dispatchLiveEvent(
        "VerificationProofRegistry",
        svc.registryContract,
        "ProofRegistered",
        samplePayload,
        samplePayload.args,
        (ev) => received.push(ev)
      );

      expect(firstAccepted).to.equal(true);
      expect(secondAccepted).to.equal(false);
      expect(received.length).to.equal(1);
      expect(received[0].eventName).to.equal("ProofRegistered");
      expect(received[0].args.verificationId).to.equal(vId);

      fakeProvider.emit("error", new Error("socket hang up"));
      expect(errors.length).to.equal(1);
      expect(errors[0].code).to.equal(ERROR_CODES.RPC_ERROR);

      await unsubscribe();
    });
  });
});
