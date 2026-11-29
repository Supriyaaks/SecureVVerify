const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying contracts with the account:", deployer.address);

  // 1. Deploy RegistrationRegistry (takes no args now)
  const Registry = await hre.ethers.getContractFactory("RegistrationRegistry");
  const registry = await Registry.deploy();
  await registry.waitForDeployment();
  const regAddr = await registry.getAddress();
  console.log("Registry deployed to:", regAddr);

  // 2. Deploy Governance using the registry address
  const Governance = await hre.ethers.getContractFactory("Governance");
  const governance = await Governance.deploy(regAddr);
  await governance.waitForDeployment();
  const govAddr = await governance.getAddress();
  console.log("Governance deployed to:", govAddr);

  // 3. Initialize Registry with Governance address
  console.log("Initializing Registry with Governance address...");
  const initTx = await registry.setGovernanceAddress(govAddr);
  await initTx.wait();
  console.log("Registry initialized successfully.");

  // 4. Grant APPROVER_ROLE to a few test accounts
  const [_, approver1, approver2, approver3] = await hre.ethers.getSigners();
  
  // Get the role hash from the contract
  const roleHash = await governance.APPROVER_ROLE();
  
  await governance.grantRole(roleHash, await approver1.getAddress());
  await governance.grantRole(roleHash, await approver2.getAddress());
  await governance.grantRole(roleHash, await approver3.getAddress());
  console.log("Roles assigned to test accounts.");

  console.log("\nDeployment Summary:");
  console.log("RegistrationRegistry:", regAddr);
  console.log("Governance:", govAddr);

  // 5. Persist deployment record so backend and tests automatically use active addresses
  const fs = require("fs");
  const path = require("path");
  const deployDir = path.join(__dirname, "..", "deployments");
  if (!fs.existsSync(deployDir)) {
    fs.mkdirSync(deployDir, { recursive: true });
  }
  const deploymentInfo = {
    network: hre.network.name,
    registryAddress: regAddr,
    governanceAddress: govAddr,
    deployedAt: new Date().toISOString()
  };
  fs.writeFileSync(
    path.join(deployDir, "localhost.json"),
    JSON.stringify(deploymentInfo, null, 2)
  );
  console.log("Deployment record saved to deployments/localhost.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
