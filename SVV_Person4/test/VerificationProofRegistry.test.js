const crypto = require("node:crypto");
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

function makeVerificationId(label) {
  return ethers.keccak256(ethers.toUtf8Bytes(label));
}

function makeSha256Commitment(preimage) {
  const digest = crypto.createHash("sha256").update(preimage).digest("hex");
  return "0x" + digest;
}

describe("Phase 2 — VerificationProofRegistry (with Phase 3 Governance Protection)", function () {
  async function deployFixture() {
    const [admin, rtoAdmin, verifier, outsider, approver1, approver2, approver3] =
      await ethers.getSigners();
    const Registry = await ethers.getContractFactory("VerificationProofRegistry");
    const registry = await Registry.deploy(admin.address);
    const receipt = await registry.deploymentTransaction().wait(1);

    const Governance = await ethers.getContractFactory("MultisigGovernance");
    const governance = await Governance.deploy(
      admin.address,
      await registry.getAddress(),
      [approver1.address, approver2.address, approver3.address],
      3600
    );
    await governance.deploymentTransaction().wait(1);
    await registry.connect(admin).setGovernanceContract(await governance.getAddress());

    const DEFAULT_ADMIN_ROLE = await registry.DEFAULT_ADMIN_ROLE();
    const RTO_ADMIN_ROLE = await registry.RTO_ADMIN_ROLE();
    const VERIFIER_ROLE = await registry.VERIFIER_ROLE();

    return {
      registry,
      governance,
      receipt,
      admin,
      rtoAdmin,
      verifier,
      outsider,
      approver1,
      approver2,
      approver3,
      DEFAULT_ADMIN_ROLE,
      RTO_ADMIN_ROLE,
      VERIFIER_ROLE,
    };
  }

  async function revokeViaMultisig(registry, governance, admin, approver1, approver2, verificationId, reasonCode, nonceLabel) {
    const nonce = ethers.keccak256(ethers.toUtf8Bytes(nonceLabel));
    const opHash = await governance.computeOperationHash(1, verificationId, ethers.ZeroHash, reasonCode);
    const proposalId = await governance.computeProposalId(opHash, nonce);
    await governance.connect(admin).proposeProofRevocation(verificationId, reasonCode, nonce);
    await governance.connect(approver1).approveProposal(proposalId, opHash);
    await governance.connect(approver2).approveProposal(proposalId, opHash);
    return governance.connect(approver1).executeProposal(proposalId, opHash);
  }

  describe("1. Deployment and Initial Roles", function () {
    it("deploys successfully with valid receipt and assigns initial admin roles", async function () {
      const { registry, receipt, admin, outsider, DEFAULT_ADMIN_ROLE, RTO_ADMIN_ROLE, VERIFIER_ROLE } =
        await deployFixture();

      expect(receipt.status).to.equal(1);
      expect(await registry.hasRole(DEFAULT_ADMIN_ROLE, admin.address)).to.equal(true);
      expect(await registry.hasRole(RTO_ADMIN_ROLE, admin.address)).to.equal(true);
      expect(await registry.hasRole(VERIFIER_ROLE, admin.address)).to.equal(false);
      expect(await registry.hasRole(DEFAULT_ADMIN_ROLE, outsider.address)).to.equal(false);
      expect(await registry.totalProofs()).to.equal(0n);
    });

    it("rejects zero address as initialAdmin", async function () {
      const Registry = await ethers.getContractFactory("VerificationProofRegistry");
      await expect(Registry.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        Registry,
        "ZeroAddress"
      );
    });
  });

  describe("2. Role Assignment and Removal", function () {
    it("allows DEFAULT_ADMIN_ROLE to grant and revoke VERIFIER_ROLE and RTO_ADMIN_ROLE", async function () {
      const { registry, admin, rtoAdmin, verifier, RTO_ADMIN_ROLE, VERIFIER_ROLE } =
        await deployFixture();

      await expect(registry.connect(admin).grantRole(VERIFIER_ROLE, verifier.address))
        .to.emit(registry, "RoleGranted")
        .withArgs(VERIFIER_ROLE, verifier.address, admin.address);
      expect(await registry.hasRole(VERIFIER_ROLE, verifier.address)).to.equal(true);

      await expect(registry.connect(admin).grantRole(RTO_ADMIN_ROLE, rtoAdmin.address))
        .to.emit(registry, "RoleGranted")
        .withArgs(RTO_ADMIN_ROLE, rtoAdmin.address, admin.address);
      expect(await registry.hasRole(RTO_ADMIN_ROLE, rtoAdmin.address)).to.equal(true);

      await expect(registry.connect(admin).revokeRole(VERIFIER_ROLE, verifier.address))
        .to.emit(registry, "RoleRevoked")
        .withArgs(VERIFIER_ROLE, verifier.address, admin.address);
      expect(await registry.hasRole(VERIFIER_ROLE, verifier.address)).to.equal(false);
    });

    it("rejects role assignment and removal by unauthorized accounts", async function () {
      const { registry, outsider, verifier, DEFAULT_ADMIN_ROLE, VERIFIER_ROLE } =
        await deployFixture();

      await expect(
        registry.connect(outsider).grantRole(VERIFIER_ROLE, verifier.address)
      )
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount")
        .withArgs(outsider.address, DEFAULT_ADMIN_ROLE);

      await expect(
        registry.connect(outsider).revokeRole(VERIFIER_ROLE, verifier.address)
      )
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount")
        .withArgs(outsider.address, DEFAULT_ADMIN_ROLE);
    });
  });

  describe("3. Proof Registration and Duplicate/Input Protection", function () {
    it("allows authorized VERIFIER_ROLE to register a proof and emits ProofRegistered", async function () {
      const { registry, admin, verifier, VERIFIER_ROLE } = await deployFixture();
      await registry.connect(admin).grantRole(VERIFIER_ROLE, verifier.address);

      const verificationId = makeVerificationId("SVV-REF-0001");
      const commitment = makeSha256Commitment("masked-ref|nonce-1|approved");

      await expect(registry.connect(verifier).registerProof(verificationId, commitment))
        .to.emit(registry, "ProofRegistered")
        .withArgs(verificationId, commitment, verifier.address, anyValue);

      expect(await registry.proofExists(verificationId)).to.equal(true);
      expect(await registry.isCommitmentRegistered(commitment)).to.equal(true);
      expect(await registry.totalProofs()).to.equal(1n);
    });

    it("allows authorized RTO_ADMIN_ROLE to register a proof", async function () {
      const { registry, admin, rtoAdmin, RTO_ADMIN_ROLE } = await deployFixture();
      await registry.connect(admin).grantRole(RTO_ADMIN_ROLE, rtoAdmin.address);

      const verificationId = makeVerificationId("SVV-REF-0002");
      const commitment = makeSha256Commitment("masked-ref|nonce-2|approved");

      await expect(registry.connect(rtoAdmin).registerProof(verificationId, commitment))
        .to.emit(registry, "ProofRegistered")
        .withArgs(verificationId, commitment, rtoAdmin.address, anyValue);
    });

    it("rejects unauthorized proof registration", async function () {
      const { registry, outsider } = await deployFixture();
      const verificationId = makeVerificationId("SVV-REF-UNAUTH");
      const commitment = makeSha256Commitment("nonce-unauth");

      await expect(registry.connect(outsider).registerProof(verificationId, commitment))
        .to.be.revertedWithCustomError(registry, "UnauthorizedCaller")
        .withArgs(outsider.address);
    });

    it("rejects duplicate verification ID registration", async function () {
      const { registry, admin } = await deployFixture();
      const verificationId = makeVerificationId("SVV-REF-DUP");
      const commitment1 = makeSha256Commitment("commitment-1");
      const commitment2 = makeSha256Commitment("commitment-2");

      await registry.connect(admin).registerProof(verificationId, commitment1);

      await expect(registry.connect(admin).registerProof(verificationId, commitment2))
        .to.be.revertedWithCustomError(registry, "ProofAlreadyExists")
        .withArgs(verificationId);
    });

    it("rejects duplicate commitment registration under a different verification ID", async function () {
      const { registry, admin } = await deployFixture();
      const verificationId1 = makeVerificationId("SVV-REF-A");
      const verificationId2 = makeVerificationId("SVV-REF-B");
      const sharedCommitment = makeSha256Commitment("replayed-commitment");

      await registry.connect(admin).registerProof(verificationId1, sharedCommitment);

      await expect(registry.connect(admin).registerProof(verificationId2, sharedCommitment))
        .to.be.revertedWithCustomError(registry, "CommitmentAlreadyRegistered")
        .withArgs(sharedCommitment);
    });

    it("rejects zero verification ID", async function () {
      const { registry, admin } = await deployFixture();
      const commitment = makeSha256Commitment("valid-commitment");

      await expect(
        registry.connect(admin).registerProof(ethers.ZeroHash, commitment)
      ).to.be.revertedWithCustomError(registry, "InvalidVerificationId");
    });

    it("rejects zero commitment", async function () {
      const { registry, admin } = await deployFixture();
      const verificationId = makeVerificationId("SVV-REF-ZERO-COMM");

      await expect(
        registry.connect(admin).registerProof(verificationId, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(registry, "InvalidCommitment");
    });
  });

  describe("4. Proof Retrieval and SHA-256 Commitment Verification", function () {
    it("retrieves exact stored proof metadata without altering the SHA-256 commitment", async function () {
      const { registry, admin, verifier, VERIFIER_ROLE } = await deployFixture();
      await registry.connect(admin).grantRole(VERIFIER_ROLE, verifier.address);

      const verificationId = makeVerificationId("SVV-REF-GET");
      const commitment = makeSha256Commitment("privacy-layer-sha256-payload");

      await registry.connect(verifier).registerProof(verificationId, commitment);
      const record = await registry.getProof(verificationId);

      expect(record.verificationId).to.equal(verificationId);
      expect(record.commitmentHash).to.equal(commitment);
      expect(record.submittedBy).to.equal(verifier.address);
      expect(record.registeredAt).to.be.gt(0n);
      expect(record.revoked).to.equal(false);
      expect(record.revokedAt).to.equal(0n);
      expect(record.revokedBy).to.equal(ethers.ZeroAddress);
      expect(record.revocationReasonCode).to.equal(0n);
    });

    it("returns false for unknown proofExists and reverts getProof/isRevoked on unknown ID", async function () {
      const { registry } = await deployFixture();
      const unknownId = makeVerificationId("SVV-REF-MISSING");

      expect(await registry.proofExists(unknownId)).to.equal(false);
      expect(await registry.proofExists(ethers.ZeroHash)).to.equal(false);

      await expect(registry.getProof(unknownId))
        .to.be.revertedWithCustomError(registry, "ProofNotFound")
        .withArgs(unknownId);

      await expect(registry.isRevoked(unknownId))
        .to.be.revertedWithCustomError(registry, "ProofNotFound")
        .withArgs(unknownId);

      await expect(registry.getProof(ethers.ZeroHash)).to.be.revertedWithCustomError(
        registry,
        "InvalidVerificationId"
      );
    });

    it("verifies matching commitment as valid and emits ProofVerified", async function () {
      const { registry, admin, outsider } = await deployFixture();
      const verificationId = makeVerificationId("SVV-REF-VERIFY-OK");
      const commitment = makeSha256Commitment("valid-sha256-preimage");

      await registry.connect(admin).registerProof(verificationId, commitment);

      const [matches, revoked, isValid] = await registry.checkCommitment(
        verificationId,
        commitment
      );
      expect(matches).to.equal(true);
      expect(revoked).to.equal(false);
      expect(isValid).to.equal(true);

      await expect(registry.connect(outsider).verifyProof(verificationId, commitment))
        .to.emit(registry, "ProofVerified")
        .withArgs(verificationId, outsider.address, true, false, true, anyValue);
    });

    it("returns false for mismatched commitment and emits ProofVerified with isValid=false", async function () {
      const { registry, admin, outsider } = await deployFixture();
      const verificationId = makeVerificationId("SVV-REF-VERIFY-BAD");
      const storedCommitment = makeSha256Commitment("correct-payload");
      const wrongCommitment = makeSha256Commitment("tampered-payload");

      await registry.connect(admin).registerProof(verificationId, storedCommitment);

      const [matches, revoked, isValid] = await registry.checkCommitment(
        verificationId,
        wrongCommitment
      );
      expect(matches).to.equal(false);
      expect(revoked).to.equal(false);
      expect(isValid).to.equal(false);

      await expect(registry.connect(outsider).verifyProof(verificationId, wrongCommitment))
        .to.emit(registry, "ProofVerified")
        .withArgs(verificationId, outsider.address, false, false, false, anyValue);
    });

    it("matches Node.js SHA-256 and distinguishes SHA-256 from EVM Keccak-256", async function () {
      const { registry } = await deployFixture();
      const sample = ethers.toUtf8Bytes("sample-commitment-input");

      const solSha256 = await registry.computeSha256(sample);
      const nodeSha256 = makeSha256Commitment(sample);
      const evmKeccak256 = ethers.keccak256(sample);

      expect(solSha256).to.equal(nodeSha256);
      expect(solSha256).to.not.equal(evmKeccak256);
    });
  });

  describe("5. Controlled Governance Revocation and Historical Record Preservation", function () {
    it("allows revocation via 2-of-3 governance, preserves original data, and emits ProofRevoked", async function () {
      const { registry, governance, admin, verifier, approver1, approver2, VERIFIER_ROLE } =
        await deployFixture();
      await registry.connect(admin).grantRole(VERIFIER_ROLE, verifier.address);

      const verificationId = makeVerificationId("SVV-REF-REVOKE-OK");
      const commitment = makeSha256Commitment("to-be-revoked");

      await registry.connect(verifier).registerProof(verificationId, commitment);
      const beforeRevoke = await registry.getProof(verificationId);
      const govAddress = await governance.getAddress();

      await expect(
        revokeViaMultisig(registry, governance, admin, approver1, approver2, verificationId, 2, "rev-1")
      )
        .to.emit(registry, "ProofRevoked")
        .withArgs(verificationId, govAddress, 2, anyValue);

      expect(await registry.isRevoked(verificationId)).to.equal(true);
      expect(await registry.proofExists(verificationId)).to.equal(true);

      const afterRevoke = await registry.getProof(verificationId);
      expect(afterRevoke.verificationId).to.equal(beforeRevoke.verificationId);
      expect(afterRevoke.commitmentHash).to.equal(beforeRevoke.commitmentHash);
      expect(afterRevoke.submittedBy).to.equal(beforeRevoke.submittedBy);
      expect(afterRevoke.registeredAt).to.equal(beforeRevoke.registeredAt);
      expect(afterRevoke.revoked).to.equal(true);
      expect(afterRevoke.revokedAt).to.be.gte(beforeRevoke.registeredAt);
      expect(afterRevoke.revokedBy).to.equal(govAddress);
      expect(afterRevoke.revocationReasonCode).to.equal(2n);

      const [matches, revoked, isValid] = await registry.checkCommitment(
        verificationId,
        commitment
      );
      expect(matches).to.equal(true);
      expect(revoked).to.equal(true);
      expect(isValid).to.equal(false);

      await expect(registry.verifyProof(verificationId, commitment))
        .to.emit(registry, "ProofVerified")
        .withArgs(verificationId, admin.address, true, true, false, anyValue);
    });

    it("rejects direct revocation by admin, verifier, or outsider (multisig bypass blocked)", async function () {
      const { registry, governance, admin, verifier, outsider, VERIFIER_ROLE } =
        await deployFixture();
      await registry.connect(admin).grantRole(VERIFIER_ROLE, verifier.address);

      const verificationId = makeVerificationId("SVV-REF-REVOKE-UNAUTH");
      const commitment = makeSha256Commitment("unauth-revoke");
      await registry.connect(verifier).registerProof(verificationId, commitment);

      const govAddress = await governance.getAddress();

      await expect(registry.connect(admin).revokeProof(verificationId, 1))
        .to.be.revertedWithCustomError(registry, "OnlyGovernanceAllowed")
        .withArgs(admin.address, govAddress);

      await expect(registry.connect(verifier).revokeProof(verificationId, 1))
        .to.be.revertedWithCustomError(registry, "OnlyGovernanceAllowed")
        .withArgs(verifier.address, govAddress);

      await expect(registry.connect(outsider).revokeProof(verificationId, 1))
        .to.be.revertedWithCustomError(registry, "OnlyGovernanceAllowed")
        .withArgs(outsider.address, govAddress);
    });

    it("rejects duplicate revocation of an already revoked proof", async function () {
      const { registry, governance, admin, approver1, approver2 } = await deployFixture();
      const verificationId = makeVerificationId("SVV-REF-REVOKE-DUP");
      const commitment = makeSha256Commitment("dup-revoke");

      await registry.connect(admin).registerProof(verificationId, commitment);
      await revokeViaMultisig(registry, governance, admin, approver1, approver2, verificationId, 1, "rev-dup-1");

      // Second revocation proposal with different reasonCode fails atomically inside registry
      const nonce2 = ethers.keccak256(ethers.toUtf8Bytes("rev-dup-2"));
      const opHash2 = await governance.computeOperationHash(1, verificationId, ethers.ZeroHash, 3);
      const proposalId2 = await governance.computeProposalId(opHash2, nonce2);
      await governance.connect(admin).proposeProofRevocation(verificationId, 3, nonce2);
      await governance.connect(approver1).approveProposal(proposalId2, opHash2);
      await governance.connect(approver2).approveProposal(proposalId2, opHash2);

      await expect(governance.connect(approver1).executeProposal(proposalId2, opHash2))
        .to.be.revertedWithCustomError(registry, "ProofAlreadyRevoked")
        .withArgs(verificationId);

      // Failed execution must NOT mark proposal2 as executed
      const proposal2 = await governance.getProposal(proposalId2);
      expect(proposal2.executed).to.equal(false);
    });

    it("rejects revocation of an unknown or zero verification ID", async function () {
      const { registry, governance, admin, approver1, approver2 } = await deployFixture();
      const unknownId = makeVerificationId("SVV-REF-REVOKE-UNKNOWN");

      const nonce = ethers.keccak256(ethers.toUtf8Bytes("rev-unknown"));
      const opHash = await governance.computeOperationHash(1, unknownId, ethers.ZeroHash, 1);
      const proposalId = await governance.computeProposalId(opHash, nonce);
      await governance.connect(admin).proposeProofRevocation(unknownId, 1, nonce);
      await governance.connect(approver1).approveProposal(proposalId, opHash);
      await governance.connect(approver2).approveProposal(proposalId, opHash);

      await expect(governance.connect(approver1).executeProposal(proposalId, opHash))
        .to.be.revertedWithCustomError(registry, "ProofNotFound")
        .withArgs(unknownId);

      await expect(
        governance.connect(admin).proposeProofRevocation(ethers.ZeroHash, 1, nonce)
      ).to.be.revertedWithCustomError(governance, "InvalidVerificationId");
    });
  });
});
