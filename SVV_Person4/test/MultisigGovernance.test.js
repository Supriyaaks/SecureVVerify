const crypto = require("node:crypto");
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

function makeVerificationId(label) {
  return ethers.keccak256(ethers.toUtf8Bytes(label));
}

function makeSha256Commitment(preimage) {
  return "0x" + crypto.createHash("sha256").update(preimage).digest("hex");
}

function makeNonce(label) {
  return ethers.keccak256(ethers.toUtf8Bytes(label));
}

const EXPIRY_SECONDS = 3600;
const OP_REGISTER = 0;
const OP_REVOKE = 1;
const STATE_PENDING = 0n;
const STATE_READY = 1n;
const STATE_EXECUTED = 2n;
const STATE_CANCELLED = 3n;
const STATE_EXPIRED = 4n;

describe("Phase 3 — MultisigGovernance (2-of-3 Approval) & Registry Bypass Protection", function () {
  async function deployFixture() {
    const [admin, proposer, approver1, approver2, approver3, approver4, outsider] =
      await ethers.getSigners();

    const Registry = await ethers.getContractFactory("VerificationProofRegistry");
    const registry = await Registry.deploy(admin.address);
    await registry.deploymentTransaction().wait(1);

    const Governance = await ethers.getContractFactory("MultisigGovernance");
    const governance = await Governance.deploy(
      admin.address,
      await registry.getAddress(),
      [approver1.address, approver2.address, approver3.address],
      EXPIRY_SECONDS
    );
    await governance.deploymentTransaction().wait(1);

    await registry.connect(admin).setGovernanceContract(await governance.getAddress());

    const PROPOSER_ROLE = await governance.PROPOSER_ROLE();
    await governance.connect(admin).grantRole(PROPOSER_ROLE, proposer.address);

    return {
      registry,
      governance,
      admin,
      proposer,
      approver1,
      approver2,
      approver3,
      approver4,
      outsider,
      PROPOSER_ROLE,
    };
  }

  describe("1. Three Approvers Configuration", function () {
    it("configures exactly three distinct approvers and exposes them via getApprovers", async function () {
      const { governance, approver1, approver2, approver3, outsider } = await deployFixture();

      const configured = await governance.getApprovers();
      expect(configured).to.deep.equal([approver1.address, approver2.address, approver3.address]);
      expect(await governance.REQUIRED_APPROVERS_COUNT()).to.equal(3n);
      expect(await governance.APPROVAL_THRESHOLD()).to.equal(2n);
      expect(await governance.isApprover(approver1.address)).to.equal(true);
      expect(await governance.isApprover(approver2.address)).to.equal(true);
      expect(await governance.isApprover(approver3.address)).to.equal(true);
      expect(await governance.isApprover(outsider.address)).to.equal(false);
    });

    it("rejects zero address and duplicate approvers at deployment", async function () {
      const { registry, admin, approver1, approver2 } = await deployFixture();
      const Governance = await ethers.getContractFactory("MultisigGovernance");
      const registryAddr = await registry.getAddress();

      await expect(
        Governance.deploy(
          admin.address,
          registryAddr,
          [approver1.address, ethers.ZeroAddress, approver2.address],
          EXPIRY_SECONDS
        )
      ).to.be.revertedWithCustomError(Governance, "ZeroAddress");

      await expect(
        Governance.deploy(
          admin.address,
          registryAddr,
          [approver1.address, approver2.address, approver1.address],
          EXPIRY_SECONDS
        )
      )
        .to.be.revertedWithCustomError(Governance, "DuplicateApprover")
        .withArgs(approver1.address);
    });

    it("allows admin to replace an approver and rejects duplicate/zero/unauthorized replacements", async function () {
      const { governance, admin, approver1, approver2, approver4, outsider } =
        await deployFixture();

      await expect(governance.connect(outsider).replaceApprover(0, approver4.address))
        .to.be.revertedWithCustomError(governance, "AccessControlUnauthorizedAccount");

      await expect(
        governance.connect(admin).replaceApprover(0, ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(governance, "ZeroAddress");

      await expect(governance.connect(admin).replaceApprover(0, approver2.address))
        .to.be.revertedWithCustomError(governance, "DuplicateApprover")
        .withArgs(approver2.address);

      await expect(governance.connect(admin).replaceApprover(0, approver4.address))
        .to.emit(governance, "ApproverConfigured")
        .withArgs(0, approver1.address, approver4.address, admin.address);

      expect(await governance.isApprover(approver1.address)).to.equal(false);
      expect(await governance.isApprover(approver4.address)).to.equal(true);
    });

    it("prevents bypassing the 3-approver invariant via direct AccessControl APPROVER_ROLE calls", async function () {
      const { governance, admin, approver4 } = await deployFixture();
      const APPROVER_ROLE = await governance.APPROVER_ROLE();

      await expect(
        governance.connect(admin).grantRole(APPROVER_ROLE, approver4.address)
      ).to.be.revertedWithCustomError(governance, "ApproverRoleManagedByConfiguration");
    });
  });

  describe("2. Proposal Creation & 2-of-3 Approval Workflow", function () {
    it("creates a registration proposal with PENDING state and 0 approvals, then executes after 2 distinct approvals", async function () {
      const { registry, governance, proposer, approver1, approver2 } = await deployFixture();

      const verificationId = makeVerificationId("SVV-MSIG-REG-01");
      const commitment = makeSha256Commitment("msig-register-commitment-1");
      const nonce = makeNonce("nonce-reg-1");

      const expectedOpHash = await governance.computeOperationHash(
        OP_REGISTER,
        verificationId,
        commitment,
        0
      );
      const expectedProposalId = await governance.computeProposalId(expectedOpHash, nonce);

      await expect(
        governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce)
      )
        .to.emit(governance, "ProposalCreated")
        .withArgs(
          expectedProposalId,
          expectedOpHash,
          OP_REGISTER,
          verificationId,
          proposer.address,
          anyValue,
          anyValue
        );

      let proposal = await governance.getProposal(expectedProposalId);
      expect(proposal.approvalCount).to.equal(0n);
      expect(proposal.executed).to.equal(false);
      expect(proposal.cancelled).to.equal(false);
      expect(await governance.getProposalState(expectedProposalId)).to.equal(STATE_PENDING);

      // First approval -> count = 1, still PENDING, execution blocked
      await expect(
        governance.connect(approver1).approveProposal(expectedProposalId, expectedOpHash)
      )
        .to.emit(governance, "ApprovalReceived")
        .withArgs(expectedProposalId, approver1.address, 1n, anyValue);

      expect(await governance.getProposalState(expectedProposalId)).to.equal(STATE_PENDING);

      await expect(
        governance.connect(approver1).executeProposal(expectedProposalId, expectedOpHash)
      )
        .to.be.revertedWithCustomError(governance, "InsufficientApprovals")
        .withArgs(expectedProposalId, 1n, 2n);

      // Second distinct approval -> count = 2, READY_FOR_EXECUTION
      await expect(
        governance.connect(approver2).approveProposal(expectedProposalId, expectedOpHash)
      )
        .to.emit(governance, "ApprovalReceived")
        .withArgs(expectedProposalId, approver2.address, 2n, anyValue)
        .and.to.emit(governance, "ProposalReadyForExecution")
        .withArgs(expectedProposalId, expectedOpHash, 2n, anyValue);

      expect(await governance.getProposalState(expectedProposalId)).to.equal(STATE_READY);

      // Execute proposal -> anchors proof in VerificationProofRegistry
      await expect(
        governance.connect(approver2).executeProposal(expectedProposalId, expectedOpHash)
      )
        .to.emit(governance, "ProposalExecuted")
        .withArgs(
          expectedProposalId,
          expectedOpHash,
          OP_REGISTER,
          verificationId,
          approver2.address,
          anyValue
        )
        .and.to.emit(registry, "ProofRegistered")
        .withArgs(verificationId, commitment, await governance.getAddress(), anyValue);

      expect(await governance.getProposalState(expectedProposalId)).to.equal(STATE_EXECUTED);
      expect(await registry.proofExists(verificationId)).to.equal(true);

      proposal = await governance.getProposal(expectedProposalId);
      expect(proposal.executed).to.equal(true);
      expect(proposal.executedBy).to.equal(approver2.address);
    });

    it("does not automatically count proposer as an approval even when proposer is also an approver", async function () {
      const { governance, admin, approver1, PROPOSER_ROLE } = await deployFixture();
      await governance.connect(admin).grantRole(PROPOSER_ROLE, approver1.address);

      const verificationId = makeVerificationId("SVV-MSIG-PROPOSER-NOT-COUNTED");
      const commitment = makeSha256Commitment("proposer-also-approver");
      const nonce = makeNonce("nonce-p-not-counted");
      const opHash = await governance.computeOperationHash(OP_REGISTER, verificationId, commitment, 0);
      const proposalId = await governance.computeProposalId(opHash, nonce);

      await governance.connect(approver1).proposeProofRegistration(verificationId, commitment, nonce);

      const proposal = await governance.getProposal(proposalId);
      expect(proposal.approvalCount).to.equal(0n);
      expect(await governance.hasApproved(proposalId, approver1.address)).to.equal(false);
    });

    it("rejects duplicate proposal creation for same operation or same nonce", async function () {
      const { governance, proposer } = await deployFixture();
      const verificationId = makeVerificationId("SVV-MSIG-DUP-PROP");
      const commitment = makeSha256Commitment("dup-prop");
      const nonce1 = makeNonce("dup-prop-n1");
      const nonce2 = makeNonce("dup-prop-n2");
      const opHash = await governance.computeOperationHash(OP_REGISTER, verificationId, commitment, 0);
      const proposalId1 = await governance.computeProposalId(opHash, nonce1);

      await governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce1);

      await expect(
        governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce1)
      )
        .to.be.revertedWithCustomError(governance, "DuplicateActiveProposal")
        .withArgs(opHash, proposalId1);

      await expect(
        governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce2)
      )
        .to.be.revertedWithCustomError(governance, "DuplicateActiveProposal")
        .withArgs(opHash, proposalId1);
    });
  });

  describe("3. Security Safeguards: Unauthorized, Duplicate Approval/Execution, Invalid Hash, Replay", function () {
    it("rejects approval from unauthorized account", async function () {
      const { governance, proposer, outsider } = await deployFixture();
      const verificationId = makeVerificationId("SVV-MSIG-UNAUTH-APPROVE");
      const commitment = makeSha256Commitment("unauth-approve");
      const nonce = makeNonce("n-unauth-app");
      const opHash = await governance.computeOperationHash(OP_REGISTER, verificationId, commitment, 0);
      const proposalId = await governance.computeProposalId(opHash, nonce);

      await governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce);

      await expect(governance.connect(outsider).approveProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(governance, "UnauthorizedApprover")
        .withArgs(outsider.address);
    });

    it("rejects duplicate approval from the same approver", async function () {
      const { governance, proposer, approver1 } = await deployFixture();
      const verificationId = makeVerificationId("SVV-MSIG-DUP-APPROVE");
      const commitment = makeSha256Commitment("dup-approve");
      const nonce = makeNonce("n-dup-app");
      const opHash = await governance.computeOperationHash(OP_REGISTER, verificationId, commitment, 0);
      const proposalId = await governance.computeProposalId(opHash, nonce);

      await governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce);
      await governance.connect(approver1).approveProposal(proposalId, opHash);

      await expect(governance.connect(approver1).approveProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(governance, "DuplicateApproval")
        .withArgs(proposalId, approver1.address);
    });

    it("rejects invalid operation hash on approval and execution", async function () {
      const { governance, proposer, approver1, approver2 } = await deployFixture();
      const verificationId = makeVerificationId("SVV-MSIG-BAD-HASH");
      const commitment = makeSha256Commitment("bad-hash");
      const nonce = makeNonce("n-bad-hash");
      const opHash = await governance.computeOperationHash(OP_REGISTER, verificationId, commitment, 0);
      const wrongOpHash = makeNonce("tampered-op-hash");
      const proposalId = await governance.computeProposalId(opHash, nonce);

      await governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce);

      await expect(governance.connect(approver1).approveProposal(proposalId, wrongOpHash))
        .to.be.revertedWithCustomError(governance, "InvalidOperationHash")
        .withArgs(wrongOpHash, opHash);

      await governance.connect(approver1).approveProposal(proposalId, opHash);
      await governance.connect(approver2).approveProposal(proposalId, opHash);

      await expect(governance.connect(approver1).executeProposal(proposalId, wrongOpHash))
        .to.be.revertedWithCustomError(governance, "InvalidOperationHash")
        .withArgs(wrongOpHash, opHash);
    });

    it("rejects duplicate execution and replay of an already-executed operation", async function () {
      const { governance, proposer, approver1, approver2 } = await deployFixture();
      const verificationId = makeVerificationId("SVV-MSIG-REPLAY");
      const commitment = makeSha256Commitment("replay-op");
      const nonce1 = makeNonce("n-replay-1");
      const nonce2 = makeNonce("n-replay-2");
      const opHash = await governance.computeOperationHash(OP_REGISTER, verificationId, commitment, 0);
      const proposalId = await governance.computeProposalId(opHash, nonce1);

      await governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce1);
      await governance.connect(approver1).approveProposal(proposalId, opHash);
      await governance.connect(approver2).approveProposal(proposalId, opHash);
      await governance.connect(approver1).executeProposal(proposalId, opHash);

      await expect(governance.connect(approver2).executeProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(governance, "ProposalAlreadyExecuted")
        .withArgs(proposalId);

      await expect(
        governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce2)
      )
        .to.be.revertedWithCustomError(governance, "OperationAlreadyExecuted")
        .withArgs(opHash);
    });
  });

  describe("4. Expiry and Cancellation", function () {
    it("rejects approval and execution after expiry and emits ProposalExpired via markExpired", async function () {
      const { governance, proposer, approver1, approver2 } = await deployFixture();
      const verificationId = makeVerificationId("SVV-MSIG-EXPIRY");
      const commitment = makeSha256Commitment("expiry-test");
      const nonce = makeNonce("n-expiry");
      const opHash = await governance.computeOperationHash(OP_REGISTER, verificationId, commitment, 0);
      const proposalId = await governance.computeProposalId(opHash, nonce);

      await governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce);
      await governance.connect(approver1).approveProposal(proposalId, opHash);

      await time.increase(EXPIRY_SECONDS + 1);

      expect(await governance.getProposalState(proposalId)).to.equal(STATE_EXPIRED);

      await expect(governance.connect(approver2).approveProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(governance, "ProposalHasExpired")
        .withArgs(proposalId);

      await expect(governance.markExpired(proposalId))
        .to.emit(governance, "ProposalExpired")
        .withArgs(proposalId, anyValue);

      await expect(governance.connect(approver1).executeProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(governance, "ProposalHasExpired")
        .withArgs(proposalId);

      // Historical record remains intact
      const stored = await governance.getProposal(proposalId);
      expect(stored.expired).to.equal(true);
      expect(stored.verificationId).to.equal(verificationId);
    });

    it("rejects execution of a ready proposal once expired", async function () {
      const { governance, proposer, approver1, approver2 } = await deployFixture();
      const verificationId = makeVerificationId("SVV-MSIG-READY-EXPIRY");
      const commitment = makeSha256Commitment("ready-expiry");
      const nonce = makeNonce("n-ready-expiry");
      const opHash = await governance.computeOperationHash(OP_REGISTER, verificationId, commitment, 0);
      const proposalId = await governance.computeProposalId(opHash, nonce);

      await governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce);
      await governance.connect(approver1).approveProposal(proposalId, opHash);
      await governance.connect(approver2).approveProposal(proposalId, opHash);

      await time.increase(EXPIRY_SECONDS + 1);

      await expect(governance.connect(approver1).executeProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(governance, "ProposalHasExpired")
        .withArgs(proposalId);
    });

    it("allows authorized cancellation, rejects unauthorized cancellation, and blocks approval/execution afterward", async function () {
      const { governance, proposer, approver1, approver2, outsider } = await deployFixture();
      const verificationId = makeVerificationId("SVV-MSIG-CANCEL");
      const commitment = makeSha256Commitment("cancel-test");
      const nonce = makeNonce("n-cancel");
      const opHash = await governance.computeOperationHash(OP_REGISTER, verificationId, commitment, 0);
      const proposalId = await governance.computeProposalId(opHash, nonce);

      await governance.connect(proposer).proposeProofRegistration(verificationId, commitment, nonce);
      await governance.connect(approver1).approveProposal(proposalId, opHash);

      await expect(governance.connect(outsider).cancelProposal(proposalId))
        .to.be.revertedWithCustomError(governance, "UnauthorizedCanceller")
        .withArgs(outsider.address);

      await expect(governance.connect(approver1).cancelProposal(proposalId))
        .to.be.revertedWithCustomError(governance, "UnauthorizedCanceller")
        .withArgs(approver1.address);

      await expect(governance.connect(proposer).cancelProposal(proposalId))
        .to.emit(governance, "ProposalCancelled")
        .withArgs(proposalId, proposer.address, anyValue);

      expect(await governance.getProposalState(proposalId)).to.equal(STATE_CANCELLED);

      await expect(governance.connect(approver2).approveProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(governance, "ProposalAlreadyCancelled")
        .withArgs(proposalId);

      await expect(governance.connect(approver1).executeProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(governance, "ProposalAlreadyCancelled")
        .withArgs(proposalId);

      const stored = await governance.getProposal(proposalId);
      expect(stored.cancelled).to.equal(true);
      expect(stored.cancelledBy).to.equal(proposer.address);
    });
  });

  describe("5. Multisig Revocation & Registry Bypass Protection", function () {
    it("blocks direct registry revocation by admin and enforces 2-of-3 multisig revocation", async function () {
      const { registry, governance, admin, proposer, approver1, approver3 } =
        await deployFixture();

      const verificationId = makeVerificationId("SVV-MSIG-REVOKE-FLOW");
      const commitment = makeSha256Commitment("revoke-via-2-of-3");
      await registry.connect(admin).registerProof(verificationId, commitment);

      const govAddress = await governance.getAddress();

      // Direct bypass attempt by admin MUST revert
      await expect(registry.connect(admin).revokeProof(verificationId, 4))
        .to.be.revertedWithCustomError(registry, "OnlyGovernanceAllowed")
        .withArgs(admin.address, govAddress);

      // Multisig revocation proposal
      const nonce = makeNonce("n-msig-revoke");
      const opHash = await governance.computeOperationHash(OP_REVOKE, verificationId, ethers.ZeroHash, 4);
      const proposalId = await governance.computeProposalId(opHash, nonce);

      await governance.connect(proposer).proposeProofRevocation(verificationId, 4, nonce);
      await governance.connect(approver1).approveProposal(proposalId, opHash);

      // Blocked at 1 approval
      await expect(governance.connect(approver1).executeProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(governance, "InsufficientApprovals")
        .withArgs(proposalId, 1n, 2n);

      // Approved by second distinct approver (approver3)
      await governance.connect(approver3).approveProposal(proposalId, opHash);

      await expect(governance.connect(proposer).executeProposal(proposalId, opHash))
        .to.emit(governance, "ProposalExecuted")
        .withArgs(proposalId, opHash, OP_REVOKE, verificationId, proposer.address, anyValue)
        .and.to.emit(registry, "ProofRevoked")
        .withArgs(verificationId, govAddress, 4, anyValue);

      const proof = await registry.getProof(verificationId);
      expect(proof.revoked).to.equal(true);
      expect(proof.revokedBy).to.equal(govAddress);
      expect(proof.revocationReasonCode).to.equal(4n);
      expect(proof.commitmentHash).to.equal(commitment);
    });

    it("restricts governance configuration on registry to DEFAULT_ADMIN_ROLE and rejects EOA/zero governance", async function () {
      const { registry, admin, outsider } = await deployFixture();
      const DEFAULT_ADMIN_ROLE = await registry.DEFAULT_ADMIN_ROLE();

      await expect(registry.connect(outsider).setGovernanceContract(outsider.address))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount")
        .withArgs(outsider.address, DEFAULT_ADMIN_ROLE);

      await expect(
        registry.connect(admin).setGovernanceContract(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(registry, "ZeroAddress");

      await expect(registry.connect(admin).setGovernanceContract(outsider.address))
        .to.be.revertedWithCustomError(registry, "InvalidGovernanceContract")
        .withArgs(outsider.address);
    });
  });
});
