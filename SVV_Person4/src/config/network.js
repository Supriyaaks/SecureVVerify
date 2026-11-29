require("dotenv").config();

/**
 * Basic network defaults for standalone Person 4 local Hardhat testing.
 * Use loadBlockchainConfig() from ./blockchainConfig for full contract & ABI validation.
 */
const networkConfig = {
  rpcUrl: process.env.RPC_URL || "http://127.0.0.1:8545",
  chainId: Number(process.env.CHAIN_ID || 31337),
  txConfirmations: Number(process.env.TX_CONFIRMATIONS || 1),
  txTimeoutMs: Number(process.env.TX_TIMEOUT_MS || 60000),
  eventFromBlock: Number(process.env.EVENT_FROM_BLOCK || 0),
};

module.exports = {
  networkConfig,
};
