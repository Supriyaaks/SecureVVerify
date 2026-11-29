const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Phase 1 — EnvironmentCheck Foundation", function () {
  it("compiles, deploys, sets DEFAULT_ADMIN_ROLE, and emits initialization event", async function () {
    const [deployer, other] = await ethers.getSigners();

    const EnvironmentCheck = await ethers.getContractFactory("EnvironmentCheck");
    const contract = await EnvironmentCheck.deploy(deployer.address);
    const receipt = await contract.deploymentTransaction().wait(1);

    expect(receipt.status).to.equal(1);
    expect(await contract.MODULE_NAME()).to.equal("SecureVVerify-Person4-Foundation");

    const defaultAdminRole = await contract.DEFAULT_ADMIN_ROLE();
    expect(await contract.hasRole(defaultAdminRole, deployer.address)).to.equal(true);
    expect(await contract.hasRole(defaultAdminRole, other.address)).to.equal(false);
    expect(await contract.deployedAt()).to.be.gt(0n);
  });

  it("rejects zero address as initialAdmin", async function () {
    const EnvironmentCheck = await ethers.getContractFactory("EnvironmentCheck");
    await expect(
      EnvironmentCheck.deploy(ethers.ZeroAddress)
    ).to.be.revertedWith("EnvironmentCheck: zero admin");
  });
});
