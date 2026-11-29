const hre = require("hardhat");

const DEFAULT_EXPIRY_DURATION_SECONDS = 3600; // 1 hour

async function deployContract(contractName, args) {
  const Factory = await hre.ethers.getContractFactory(contractName);
  const contract = await Factory.deploy(...args);
  const deployTx = contract.deploymentTransaction();

  if (!deployTx) {
    throw new Error(`${contractName}: missing deployment transaction`);
  }

  console.log(`${contractName} deployment tx hash:`, deployTx.hash);
  const receipt = await deployTx.wait(1);

  if (!receipt || receipt.status !== 1) {
    throw new Error(`${contractName}: deployment transaction failed or reverted`);
  }

  const address = await contract.getAddress();
  console.log(`${contractName} deployed at:`, address, `(block ${receipt.blockNumber})`);

  return {
    contract,
    address,
    txHash: deployTx.hash,
    blockNumber: receipt.blockNumber,
    status: receipt.status,
  };
}

async function main() {
  const signers = await hre.ethers.getSigners();
  if (signers.length < 4) {
    throw new Error("Expected at least 4 signers (deployer + 3 distinct approvers)");
  }

  const [deployer, approver1, approver2, approver3] = signers;
  const network = await hre.ethers.provider.getNetwork();

  const approverAddresses = [
    process.env.APPROVER_1_ADDRESS || approver1.address,
    process.env.APPROVER_2_ADDRESS || approver2.address,
    process.env.APPROVER_3_ADDRESS || approver3.address,
  ];

  console.log("Deploying SVV_Person4 contracts...");
  console.log("Network:", hre.network.name, "Chain ID:", network.chainId.toString());
  console.log("Deployer / initialAdmin:", deployer.address);
  console.log("Approvers:", approverAddresses);

  const envCheck = await deployContract("EnvironmentCheck", [deployer.address]);
  const registry = await deployContract("VerificationProofRegistry", [deployer.address]);
  const governance = await deployContract("MultisigGovernance", [
    deployer.address,
    registry.address,
    approverAddresses,
    DEFAULT_EXPIRY_DURATION_SECONDS,
  ]);

  const setGovTx = await registry.contract.connect(deployer).setGovernanceContract(governance.address);
  console.log("setGovernanceContract tx hash:", setGovTx.hash);
  const setGovReceipt = await setGovTx.wait(1);

  if (!setGovReceipt || setGovReceipt.status !== 1) {
    throw new Error("setGovernanceContract transaction failed or reverted");
  }
  console.log(
    "Registry governance configured:",
    governance.address,
    `(block ${setGovReceipt.blockNumber})`
  );

  return {
    network: hre.network.name,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    approvers: approverAddresses,
    environmentCheck: {
      address: envCheck.address,
      txHash: envCheck.txHash,
      blockNumber: envCheck.blockNumber,
      status: envCheck.status,
    },
    verificationProofRegistry: {
      address: registry.address,
      txHash: registry.txHash,
      blockNumber: registry.blockNumber,
      status: registry.status,
    },
    multisigGovernance: {
      address: governance.address,
      txHash: governance.txHash,
      blockNumber: governance.blockNumber,
      status: governance.status,
    },
    governanceLinkTx: {
      txHash: setGovTx.hash,
      blockNumber: setGovReceipt.blockNumber,
      status: setGovReceipt.status,
    },
  };
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

module.exports = { main, deployContract, DEFAULT_EXPIRY_DURATION_SECONDS };
