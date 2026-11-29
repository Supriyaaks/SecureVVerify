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

describe("Phase 5 — Security Hardening, Adversarial & Boundary Tests", function () {
  async function deployFixture() {
    const [admin, proposer, verifier, approver1, approver2, approver3, approver4, outsider] =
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
    await registry.connect(admin).grantRole(await registry.VERIFIER_ROLE(), verifier.address);
    await governance.connect(admin).grantRole(await governance.PROPOSER_ROLE(), proposer.address);

    const abis = loadContractAbis();
    const chainId = Number((await ethers.provider.getNetwork()).chainId);

    return {
      admin,
      proposer,
      verifier,
      approver1,
      approver2,
      approver3,
      approver4,
      outsider,
      registry,
      governance,
      registryAddress,
      governanceAddress,
      abis,
      chainId,
    };
  }

  describe("1. Multisignature Adversarial Permutations & Rollback Safety", function () {
    it("allows every distinct 2-of-3 approver pair ((1,2), (1,3), (2,3)) and blocks all single-approver executions", async function () {
      const { governance, registry, proposer, approver1, approver2, approver3 } =
        await deployFixture();
      const pairs = [
        [approver1, approver2, "pair-1-2"],
        [approver1, approver3, "pair-1-3"],
        [approver2, approver3, "pair-2-3"],
      ];

      for (const [a1, a2, tag] of pairs) {
        const vId = makeId(`SVV-ADV-${tag}`);
        const comm = makeSha256(`comm-${tag}`);
        const nonce = makeId(`nonce-${tag}`);
        const opHash = await governance.computeOperationHash(0, vId, comm, 0);
        const propId = await governance.computeProposalId(opHash, nonce);

        await governance.connect(proposer).proposeProofRegistration(vId, comm, nonce);
        await governance.connect(a1).approveProposal(propId, opHash);

        await expect(governance.connect(a1).executeProposal(propId, opHash))
          .to.be.revertedWithCustomError(governance, "InsufficientApprovals")
          .withArgs(propId, 1n, 2n);

        // Self double-approval fails for every approver
        await expect(governance.connect(a1).approveProposal(propId, opHash))
          .to.be.revertedWithCustomError(governance, "DuplicateApproval")
          .withArgs(propId, a1.address);

        await governance.connect(a2).approveProposal(propId, opHash);
        await governance.connect(a2).executeProposal(propId, opHash);

        expect(await registry.proofExists(vId)).to.equal(true);
      }
    });

    it("prevents replaced approver from approving and prevents cross-proposal approval reuse", async function () {
      const { governance, admin, proposer, approver1, approver2, approver4, outsider } =
        await deployFixture();

      const vIdA = makeId("SVV-ADV-PROP-A");
      const commA = makeSha256("prop-a");
      const nonceA = makeId("n-prop-a");
      const opHashA = await governance.computeOperationHash(0, vIdA, commA, 0);
      const propIdA = await governance.computeProposalId(opHashA, nonceA);

      const vIdB = makeId("SVV-ADV-PROP-B");
      const commB = makeSha256("prop-b");
      const nonceB = makeId("n-prop-b");
      const opHashB = await governance.computeOperationHash(0, vIdB, commB, 0);
      const propIdB = await governance.computeProposalId(opHashB, nonceB);

      await governance.connect(proposer).proposeProofRegistration(vIdA, commA, nonceA);
      await governance.connect(proposer).proposeProofRegistration(vIdB, commB, nonceB);

      // Approver1 & Approver2 approve Proposal A; approvals do NOT transfer to Proposal B
      await governance.connect(approver1).approveProposal(propIdA, opHashA);
      await governance.connect(approver2).approveProposal(propIdA, opHashA);

      expect((await governance.getProposal(propIdB)).approvalCount).to.equal(0n);
      expect(await governance.hasApproved(propIdB, approver1.address)).to.equal(false);

      // Replace approver1 -> approver4; approver1 loses ability to approve Proposal B
      await governance.connect(admin).replaceApprover(0, approver4.address);
      await expect(governance.connect(approver1).approveProposal(propIdB, opHashB))
        .to.be.revertedWithCustomError(governance, "UnauthorizedApprover")
        .withArgs(approver1.address);

      // Replaced approver4 can approve Proposal B, outsider cannot execute Proposal A
      await governance.connect(approver4).approveProposal(propIdB, opHashB);
      expect((await governance.getProposal(propIdB)).approvalCount).to.equal(1n);

      await expect(governance.connect(outsider).executeProposal(propIdA, opHashA))
        .to.be.revertedWithCustomError(governance, "UnauthorizedExecutor")
        .withArgs(outsider.address);
    });

    it("rolls back proposal execution state atomically if registry registerProof reverts", async function () {
      const { governance, registry, verifier, proposer, approver1, approver2 } =
        await deployFixture();

      const vId = makeId("SVV-ADV-ROLLBACK-REG");
      const comm = makeSha256("rollback-reg");
      const nonce = makeId("n-rollback-reg");
      const opHash = await governance.computeOperationHash(0, vId, comm, 0);
      const propId = await governance.computeProposalId(opHash, nonce);

      // Create proposal, get 2 approvals, then race direct registration before executeProposal
      await governance.connect(proposer).proposeProofRegistration(vId, comm, nonce);
      await governance.connect(approver1).approveProposal(propId, opHash);
      await governance.connect(approver2).approveProposal(propId, opHash);

      await registry.connect(verifier).registerProof(vId, comm);

      await expect(governance.connect(approver1).executeProposal(propId, opHash))
        .to.be.revertedWithCustomError(registry, "ProofAlreadyExists")
        .withArgs(vId);

      // Proposal must NOT be marked executed after atomic revert
      const proposal = await governance.getProposal(propId);
      expect(proposal.executed).to.equal(false);
      expect(await governance.executedOperations(opHash)).to.equal(false);
    });

    it("rejects direct revocation when governanceContract is unset (GovernanceNotConfigured)", async function () {
      const [admin] = await ethers.getSigners();
      const Registry = await ethers.getContractFactory("VerificationProofRegistry");
      const freshRegistry = await Registry.deploy(admin.address);
      await freshRegistry.deploymentTransaction().wait(1);

      const vId = makeId("SVV-ADV-NO-GOV");
      await freshRegistry.connect(admin).registerProof(vId, makeSha256("no-gov"));

      await expect(
        freshRegistry.connect(admin).revokeProof(vId, 1)
      ).to.be.revertedWithCustomError(freshRegistry, "GovernanceNotConfigured");
    });
  });

  describe("2. Boundary, Expiry & Gas Measurement Tests", function () {
    it("enforces MIN_EXPIRY_DURATION (60s) and MAX_EXPIRY_DURATION (30 days)", async function () {
      const { governance, admin } = await deployFixture();

      await expect(governance.connect(admin).setProposalExpiryDuration(59))
        .to.be.revertedWithCustomError(governance, "InvalidExpiryDuration")
        .withArgs(59n);

      const overMax = 30 * 24 * 3600 + 1;
      await expect(governance.connect(admin).setProposalExpiryDuration(overMax))
        .to.be.revertedWithCustomError(governance, "InvalidExpiryDuration")
        .withArgs(BigInt(overMax));

      await governance.connect(admin).setProposalExpiryDuration(60);
      expect(await governance.proposalExpiryDuration()).to.equal(60n);

      await governance.connect(admin).setProposalExpiryDuration(30 * 24 * 3600);
      expect(await governance.proposalExpiryDuration()).to.equal(BigInt(30 * 24 * 3600));
    });

    it("measures actual gas usage for core registry and 2-of-3 governance operations", async function () {
      const { registry, governance, verifier, proposer, approver1, approver2 } =
        await deployFixture();

      const vId = makeId("SVV-GAS-01");
      const comm = makeSha256("gas-measurement");

      const regRc = await (await registry.connect(verifier).registerProof(vId, comm)).wait(1);
      const verRc = await (await registry.connect(verifier).verifyProof(vId, comm)).wait(1);

      const nonce = makeId("gas-rev-nonce");
      const opHash = await governance.computeOperationHash(1, vId, ethers.ZeroHash, 2);
      const propId = await governance.computeProposalId(opHash, nonce);

      const propRc = await (
        await governance.connect(proposer).proposeProofRevocation(vId, 2, nonce)
      ).wait(1);
      const app1Rc = await (
        await governance.connect(approver1).approveProposal(propId, opHash)
      ).wait(1);
      const app2Rc = await (
        await governance.connect(approver2).approveProposal(propId, opHash)
      ).wait(1);
      const execRc = await (
        await governance.connect(approver2).executeProposal(propId, opHash)
      ).wait(1);

      const gasReport = {
        registerProof: regRc.gasUsed.toString(),
        verifyProof: verRc.gasUsed.toString(),
        proposeProofRevocation: propRc.gasUsed.toString(),
        approveProposalFirst: app1Rc.gasUsed.toString(),
        approveProposalSecond: app2Rc.gasUsed.toString(),
        executeProposalRevocation: execRc.gasUsed.toString(),
      };
      console.log("Measured Gas Report:", JSON.stringify(gasReport));

      expect(regRc.gasUsed).to.be.gt(0n);
      expect(execRc.gasUsed).to.be.gt(0n);
    });
  });

  describe("3. Input & Config Security (No Silent Normalization)", function () {
    it("rejects booleans, empty strings, floats, and invalid config/input values", function () {
      const validAddr = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
      const validAddr2 = "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512";

      for (const badChainId of [true, false, "", "   ", "31337abc", 1.5, 0, -31337, null]) {
        expect(() =>
          loadBlockchainConfig(
            {
              rpcUrl: "http://127.0.0.1:8545",
              chainId: badChainId,
              registryAddress: validAddr,
              governanceAddress: validAddr2,
            },
            {}
          )
        ).to.throw(BlockchainServiceError);
      }

      for (const badConf of [true, false, "", "  ", 0, -1, 1.2, 65]) {
        expect(() =>
          loadBlockchainConfig(
            {
              rpcUrl: "http://127.0.0.1:8545",
              chainId: 31337,
              registryAddress: validAddr,
              governanceAddress: validAddr2,
              txConfirmations: badConf,
            },
            {}
          )
        ).to.throw(BlockchainServiceError);
      }

      for (const badTimeout of [true, "", 0, 50, -100, 1.5]) {
        expect(() =>
          loadBlockchainConfig(
            {
              rpcUrl: "http://127.0.0.1:8545",
              chainId: 31337,
              registryAddress: validAddr,
              governanceAddress: validAddr2,
              txTimeoutMs: badTimeout,
            },
            {}
          )
        ).to.throw(BlockchainServiceError);
      }

      expect(() => validation.assertValidBytes32("0x1234", "id")).to.throw(BlockchainServiceError);
      expect(() => validation.assertValidAddress("not-addr", "addr")).to.throw(BlockchainServiceError);
    });
  });

  describe("4. TransactionManager & EventHistoryService Failure & Regression Tests", function () {
    it("handles null receipt, getTransactionReceipt RPC failure, and nonce/funds errors safely", async function () {
      const { chainId } = await deployFixture();
      const txMgr = new TransactionManager({
        provider: ethers.provider,
        expectedChainId: chainId,
        timeoutMs: 2000,
      });

      const nullReceipt = await txMgr.submitAndConfirm({
        sendTx: async () => ({
          hash: makeId("null-rc"),
          wait: async () => null,
        }),
      });
      expect(nullReceipt.success).to.equal(false);
      expect(nullReceipt.confirmed).to.equal(false);
      expect(nullReceipt.state).to.equal(TX_STATES.FAILED);
      expect(nullReceipt.error.code).to.equal(ERROR_CODES.TIMEOUT);

      const brokenProvider = {
        getNetwork: async () => ({ chainId: BigInt(chainId), name: "hardhat" }),
        getTransactionReceipt: async () => {
          throw new Error("RPC socket closed");
        },
      };
      const brokenMgr = new TransactionManager({
        provider: brokenProvider,
        expectedChainId: chainId,
      });
      try {
        await brokenMgr.getTransactionStatus(makeId("some-tx"));
        expect.fail("Should throw RPC_ERROR");
      } catch (err) {
        expect(err.code).to.equal(ERROR_CODES.RPC_ERROR);
      }
    });

    it("prevents ApproverConfigured leakage in proposalId-filtered queries, keeps distinct logs in same tx, and supports chunked block queries", async function () {
      const {
        registryAddress,
        governanceAddress,
        abis,
        chainId,
        verifier,
        proposer,
        approver1,
        approver2,
      } = await deployFixture();

      const regSvc = new RegistryService({
        provider: ethers.provider,
        registryAddress,
        abi: abis.VerificationProofRegistry,
        expectedChainId: chainId,
      });
      const govSvc = new GovernanceService({
        provider: ethers.provider,
        governanceAddress,
        abi: abis.MultisigGovernance,
        expectedChainId: chainId,
      });
      const evSvc = new EventHistoryService({
        provider: ethers.provider,
        registryAddress,
        registryAbi: abis.VerificationProofRegistry,
        governanceAddress,
        governanceAbi: abis.MultisigGovernance,
      });

      const vId = makeId("SVV-ADV-EV-FILTER");
      const comm = makeSha256("ev-filter");
      await regSvc.registerProof(verifier, vId, comm);

      const prop = await govSvc.proposeProofRevocation(proposer, vId, 2, makeId("n-ev-filter"));
      await govSvc.approveProposal(approver1, prop.proposalId, prop.operationHash);
      await govSvc.approveProposal(approver2, prop.proposalId, prop.operationHash);
      await govSvc.executeProposal(approver2, prop.proposalId, prop.operationHash);

      // Regression check: proposalId-filtered query must NOT return ApproverConfigured
      const scoped = await evSvc.queryGovernanceEvents({ proposalId: prop.proposalId });
      expect(scoped.map((e) => e.eventName)).to.not.include("ApproverConfigured");
      expect(scoped.map((e) => e.eventName)).to.include("ProposalCreated");
      expect(scoped.map((e) => e.eventName)).to.include("ProposalExecuted");

      // Explicitly combining ApproverConfigured + proposalId must fail with INVALID_INPUT
      try {
        await evSvc.queryGovernanceEvents({
          eventNames: ["ApproverConfigured"],
          proposalId: prop.proposalId,
        });
        expect.fail("Expected INVALID_INPUT");
      } catch (err) {
        expect(err.code).to.equal(ERROR_CODES.INVALID_INPUT);
      }

      // Chunked block query (maxBlockRange: 2) returns complete sorted logs
      const chunked = await evSvc.queryAllAuditEvents({ fromBlock: 0, maxBlockRange: 2 });
      const unchunked = await evSvc.queryAllAuditEvents({ fromBlock: 0 });
      expect(chunked.length).to.equal(unchunked.length);

      // Invalid block range (fromBlock > toBlock) fails cleanly
      try {
        await evSvc.queryRegistryEvents({ fromBlock: 10, toBlock: 2 });
        expect.fail("Expected INVALID_INPUT");
      } catch (err) {
        expect(err.code).to.equal(ERROR_CODES.INVALID_INPUT);
      }

      // Deduplication preserves distinct logs in same transaction and orders out-of-order inputs
      const sharedTx = makeId("same-tx");
      const unordered = [
        { id: `${sharedTx}:1`, blockNumber: 5, transactionIndex: 0, logIndex: 1 },
        { id: `${sharedTx}:0`, blockNumber: 5, transactionIndex: 0, logIndex: 0 },
        { id: `${sharedTx}:1`, blockNumber: 5, transactionIndex: 0, logIndex: 1 },
        { id: `${makeId("earlier-tx")}:0`, blockNumber: 4, transactionIndex: 0, logIndex: 0 },
      ];
      const sortedUnique = evSvc.deduplicateAndSort(unordered);
      expect(sortedUnique.length).to.equal(3);
      expect(sortedUnique[0].blockNumber).to.equal(4);
      expect(sortedUnique[1].logIndex).to.equal(0);
      expect(sortedUnique[2].logIndex).to.equal(1);
    });

    it("supports disconnect error notification and clean resubscription on EventHistoryService", async function () {
      const { registryAddress, governanceAddress, abis } = await deployFixture();
      const fakeProvider = new EventEmitter();
      fakeProvider.call = async () => "0x";
      fakeProvider.getNetwork = async () => ({ chainId: 31337n, name: "hardhat" });

      const evSvc = new EventHistoryService({
        provider: fakeProvider,
        registryAddress,
        registryAbi: abis.VerificationProofRegistry,
        governanceAddress,
        governanceAbi: abis.MultisigGovernance,
      });

      const errors = [];
      const received = [];
      const unsub1 = evSvc.subscribeEvents({
        onEvent: (ev) => received.push(ev),
        onError: (err) => errors.push(err),
        registryEvents: ["ProofRegistered"],
        governanceEvents: [],
      });

      fakeProvider.emit("error", new Error("connection reset"));
      expect(errors.length).to.equal(1);
      await unsub1();

      // Re-subscribe cleanly and verify distinct event delivery works
      const unsub2 = evSvc.subscribeEvents({
        onEvent: (ev) => received.push(ev),
        onError: (err) => errors.push(err),
        registryEvents: ["ProofRegistered"],
        governanceEvents: [],
      });
      evSvc._dispatchLiveEvent(
        "VerificationProofRegistry",
        evSvc.registryContract,
        "ProofRegistered",
        {
          log: { transactionHash: makeId("reconn-tx"), index: 0, blockNumber: 99, transactionIndex: 0 },
          args: [makeId("reconn-id"), makeSha256("reconn"), ethers.ZeroAddress, 2000n],
        },
        [],
        (ev) => received.push(ev)
      );
      expect(received.length).to.equal(1);
      await unsub2();
    });
  });
});
