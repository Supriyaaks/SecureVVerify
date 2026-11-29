const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("VeraPlate Smart Contracts Suite", function () {
  let registry;
  let governance;
  let deployer, approver1, approver2, approver3, unauthorizedUser;
  let approverRole;

  // Salted commitment test hashes (bytes32)
  const TEST_PLATE_HASH_1 = ethers.keccak256(ethers.toUtf8Bytes("KA03AB1234:veraplate_salt_test"));
  const TEST_PLATE_HASH_2 = ethers.keccak256(ethers.toUtf8Bytes("MH12CD5678:veraplate_salt_test"));

  // Status Enum: 0: UNKNOWN, 1: ACTIVE, 2: SUSPENDED, 3: REVOKED
  const STATUS_UNKNOWN = 0;
  const STATUS_ACTIVE = 1;
  const STATUS_SUSPENDED = 2;
  const STATUS_REVOKED = 3;

  beforeEach(async function () {
    [deployer, approver1, approver2, approver3, unauthorizedUser] = await ethers.getSigners();

    // 1. Deploy RegistrationRegistry
    const RegistryFactory = await ethers.getContractFactory("RegistrationRegistry");
    registry = await RegistryFactory.deploy();
    await registry.waitForDeployment();

    // 2. Deploy Governance with registry address
    const GovernanceFactory = await ethers.getContractFactory("Governance");
    governance = await GovernanceFactory.deploy(await registry.getAddress());
    await governance.waitForDeployment();

    // 3. Link Registry to Governance
    await registry.setGovernanceAddress(await governance.getAddress());

    // 4. Grant APPROVER_ROLE to approvers
    approverRole = await governance.APPROVER_ROLE();
    await governance.grantRole(approverRole, approver1.address);
    await governance.grantRole(approverRole, approver2.address);
    await governance.grantRole(approverRole, approver3.address);
  });

  describe("Deployment and Initialization", function () {
    it("should correctly configure the governance address in registry", async function () {
      expect(await registry.governanceAddress()).to.equal(await governance.getAddress());
      expect(await registry.isInitialized()).to.be.true;
    });

    it("should reject re-initializing the governance address", async function () {
      await expect(
        registry.setGovernanceAddress(unauthorizedUser.address)
      ).to.be.revertedWith("Governance already configured");
    });

    it("should return UNKNOWN status for unindexed identifiers", async function () {
      const status = await registry.getStatus(TEST_PLATE_HASH_1);
      expect(status).to.equal(STATUS_UNKNOWN);
    });
  });

  describe("Vehicle Registration (Privacy-Preserving)", function () {
    it("should allow DEFAULT_ADMIN_ROLE to register a vehicle with protected identifier", async function () {
      const tx = await registry.registerVehicle(TEST_PLATE_HASH_1, STATUS_ACTIVE);
      const receipt = await tx.wait();
      expect(receipt.status).to.equal(1);

      const status = await registry.getStatus(TEST_PLATE_HASH_1);
      expect(status).to.equal(STATUS_ACTIVE);
    });

    it("should reject registration from non-admin accounts", async function () {
      await expect(
        registry.connect(unauthorizedUser).registerVehicle(TEST_PLATE_HASH_1, STATUS_ACTIVE)
      ).to.be.reverted;
    });

    it("should reject registering the same vehicle identifier twice", async function () {
      await registry.registerVehicle(TEST_PLATE_HASH_1, STATUS_ACTIVE);
      await expect(
        registry.registerVehicle(TEST_PLATE_HASH_1, STATUS_ACTIVE)
      ).to.be.revertedWith("Vehicle already registered");
    });
  });

  describe("Governance 2-of-3 Multisig Workflow", function () {
    beforeEach(async function () {
      // Register active vehicle first
      await registry.registerVehicle(TEST_PLATE_HASH_1, STATUS_ACTIVE);
    });

    it("should enforce that only APPROVER_ROLE can propose a status change", async function () {
      await expect(
        governance.connect(unauthorizedUser).proposeChange(TEST_PLATE_HASH_1, STATUS_REVOKED)
      ).to.be.reverted;

      await expect(
        governance.connect(approver1).proposeChange(TEST_PLATE_HASH_1, STATUS_REVOKED)
      ).to.emit(governance, "ProposalCreated")
       .withArgs(1, TEST_PLATE_HASH_1, STATUS_REVOKED);

      expect(await governance.proposalCount()).to.equal(1);
    });

    it("should enforce the 2-of-3 consensus threshold before executing status changes", async function () {
      // Propose revocation
      await governance.connect(approver1).proposeChange(TEST_PLATE_HASH_1, STATUS_REVOKED);
      const proposalId = 1;

      // Status in registry must STILL be ACTIVE before threshold is reached
      expect(await registry.getStatus(TEST_PLATE_HASH_1)).to.equal(STATUS_ACTIVE);

      // Attempt execution with 0 votes -> should revert
      await expect(
        governance.connect(approver1).executeProposal(proposalId)
      ).to.be.revertedWith("Threshold not met");

      // Approver 1 votes
      await expect(governance.connect(approver1).castVote(proposalId))
        .to.emit(governance, "VoteCast")
        .withArgs(proposalId, approver1.address);

      expect(await governance.getVoteCount(proposalId)).to.equal(1);

      // Still 1 vote -> execution reverts
      await expect(
        governance.connect(approver1).executeProposal(proposalId)
      ).to.be.revertedWith("Threshold not met");

      // Approver 1 cannot vote twice
      await expect(
        governance.connect(approver1).castVote(proposalId)
      ).to.be.revertedWith("Already voted on this proposal");

      // Approver 2 votes -> threshold (2) reached!
      await governance.connect(approver2).castVote(proposalId);
      expect(await governance.getVoteCount(proposalId)).to.equal(2);

      // Execute proposal
      await expect(governance.connect(approver1).executeProposal(proposalId))
        .to.emit(governance, "ProposalExecuted")
        .withArgs(proposalId, TEST_PLATE_HASH_1);

      // Verify that status in RegistrationRegistry is now REVOKED!
      expect(await registry.getStatus(TEST_PLATE_HASH_1)).to.equal(STATUS_REVOKED);

      // Cannot execute again
      await expect(
        governance.connect(approver1).executeProposal(proposalId)
      ).to.be.revertedWith("Already executed");
    });

    it("should reject direct status updates bypassing Governance", async function () {
      await expect(
        registry.connect(deployer).updateStatus(TEST_PLATE_HASH_1, STATUS_REVOKED)
      ).to.be.reverted;

      await expect(
        registry.connect(unauthorizedUser).updateStatus(TEST_PLATE_HASH_1, STATUS_REVOKED)
      ).to.be.reverted;
    });
  });
});
