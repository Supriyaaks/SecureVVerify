require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

const LOCAL_RPC_URL = process.env.RPC_URL || "http://127.0.0.1:8545";
const LOCAL_CHAIN_ID = Number(process.env.CHAIN_ID || 31337);

// Only load explicit private keys if provided in local .env (never commit real keys)
const localAccounts = [
  process.env.DEPLOYER_PRIVATE_KEY || process.env.PROPOSER_PRIVATE_KEY,
  process.env.APPROVER_1_PRIVATE_KEY,
  process.env.APPROVER_2_PRIVATE_KEY,
  process.env.APPROVER_3_PRIVATE_KEY,
].filter((key) => typeof key === "string" && key.trim().length > 0);

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      evmVersion: "cancun",
    },
  },
  defaultNetwork: "hardhat",
  networks: {
    hardhat: {
      chainId: 31337,
    },
    localhost: {
      url: LOCAL_RPC_URL,
      chainId: LOCAL_CHAIN_ID,
      ...(localAccounts.length > 0 ? { accounts: localAccounts } : {}),
    },
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
};
