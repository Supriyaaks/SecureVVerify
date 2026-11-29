const { ethers } = require("ethers");
const { ERROR_CODES, BlockchainServiceError } = require("../types/blockchain");

const BYTES32_REGEX = /^0x[0-9a-fA-F]{64}$/;
const ZERO_BYTES32 = ethers.ZeroHash;

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      `${fieldName} must be a non-empty string`,
      { field: fieldName }
    );
  }
  return value.trim();
}

function assertValidRpcUrl(rpcUrl, fieldName = "rpcUrl") {
  const trimmed = assertNonEmptyString(rpcUrl, fieldName);
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_CONFIG,
      `${fieldName} is not a valid URL`,
      { field: fieldName }
    );
  }
  if (!["http:", "https:", "ws:", "wss:"].includes(parsed.protocol)) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_CONFIG,
      `${fieldName} must use http, https, ws, or wss protocol`,
      { field: fieldName, protocol: parsed.protocol }
    );
  }
  return trimmed;
}

function parseStrictInteger(value, fieldName, errorCode = ERROR_CODES.INVALID_CONFIG) {
  if (typeof value === "boolean" || value === null || value === undefined) {
    throw new BlockchainServiceError(errorCode, `${fieldName} must be an integer`, {
      field: fieldName,
    });
  }
  if (typeof value === "bigint") {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw new BlockchainServiceError(errorCode, `${fieldName} exceeds safe integer bounds`, {
        field: fieldName,
      });
    }
    return Number(value);
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new BlockchainServiceError(errorCode, `${fieldName} must be a safe integer`, {
        field: fieldName,
      });
    }
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      throw new BlockchainServiceError(errorCode, `${fieldName} must be a valid integer string`, {
        field: fieldName,
      });
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed)) {
      throw new BlockchainServiceError(errorCode, `${fieldName} exceeds safe integer bounds`, {
        field: fieldName,
      });
    }
    return parsed;
  }
  throw new BlockchainServiceError(errorCode, `${fieldName} must be an integer`, {
    field: fieldName,
  });
}

function assertValidChainId(chainId, fieldName = "chainId") {
  const num = parseStrictInteger(chainId, fieldName, ERROR_CODES.INVALID_CONFIG);
  if (num <= 0) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_CONFIG,
      `${fieldName} must be a positive integer`,
      { field: fieldName }
    );
  }
  return num;
}

function assertValidAddress(address, fieldName = "address", { allowZero = false } = {}) {
  const trimmed = assertNonEmptyString(address, fieldName);
  if (!ethers.isAddress(trimmed)) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      `${fieldName} is not a valid Ethereum address`,
      { field: fieldName }
    );
  }
  const checksummed = ethers.getAddress(trimmed);
  if (!allowZero && checksummed === ethers.ZeroAddress) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      `${fieldName} cannot be the zero address`,
      { field: fieldName }
    );
  }
  return checksummed;
}

function assertValidBytes32(value, fieldName = "bytes32Value", { allowZero = false } = {}) {
  const trimmed = assertNonEmptyString(value, fieldName);
  if (!BYTES32_REGEX.test(trimmed)) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      `${fieldName} must be a 0x-prefixed 32-byte hex string (66 characters)`,
      { field: fieldName }
    );
  }
  const normalized = trimmed.toLowerCase();
  if (!allowZero && normalized === ZERO_BYTES32) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      `${fieldName} cannot be zero bytes32`,
      { field: fieldName }
    );
  }
  return normalized;
}

function assertValidProposalId(proposalId) {
  return assertValidBytes32(proposalId, "proposalId", { allowZero: false });
}

function assertValidTxHash(txHash) {
  return assertValidBytes32(txHash, "txHash", { allowZero: false });
}

function assertValidReasonCode(reasonCode) {
  if (
    typeof reasonCode !== "number" ||
    !Number.isInteger(reasonCode) ||
    reasonCode < 0 ||
    reasonCode > 255
  ) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "reasonCode must be an integer between 0 and 255",
      { field: "reasonCode" }
    );
  }
  return reasonCode;
}

function assertValidPositiveInt(value, fieldName, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const num = parseStrictInteger(value, fieldName, ERROR_CODES.INVALID_CONFIG);
  if (num < min || num > max) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_CONFIG,
      `${fieldName} must be an integer between ${min} and ${max}`,
      { field: fieldName }
    );
  }
  return num;
}

function validateBlockchainConfig(rawConfig) {
  if (!rawConfig || typeof rawConfig !== "object") {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_CONFIG,
      "Configuration object is required"
    );
  }

  const rpcUrl = assertValidRpcUrl(rawConfig.rpcUrl, "RPC_URL");
  const chainId = assertValidChainId(rawConfig.chainId, "CHAIN_ID");

  let registryAddress;
  try {
    registryAddress = assertValidAddress(
      rawConfig.registryAddress,
      "VERIFICATION_REGISTRY_ADDRESS"
    );
  } catch (err) {
    throw new BlockchainServiceError(ERROR_CODES.INVALID_CONFIG, err.message, err.details);
  }

  let governanceAddress;
  try {
    governanceAddress = assertValidAddress(
      rawConfig.governanceAddress,
      "MULTISIG_GOVERNANCE_ADDRESS"
    );
  } catch (err) {
    throw new BlockchainServiceError(ERROR_CODES.INVALID_CONFIG, err.message, err.details);
  }

  const txConfirmations = assertValidPositiveInt(
    rawConfig.txConfirmations ?? 1,
    "TX_CONFIRMATIONS",
    { min: 1, max: 64 }
  );
  const txTimeoutMs = assertValidPositiveInt(
    rawConfig.txTimeoutMs ?? 60000,
    "TX_TIMEOUT_MS",
    { min: 100, max: 600000 }
  );
  const eventFromBlock = assertValidPositiveInt(
    rawConfig.eventFromBlock ?? 0,
    "EVENT_FROM_BLOCK",
    { min: 0 }
  );

  return {
    rpcUrl,
    chainId,
    registryAddress,
    governanceAddress,
    txConfirmations,
    txTimeoutMs,
    eventFromBlock,
  };
}

module.exports = {
  BYTES32_REGEX,
  assertNonEmptyString,
  assertValidRpcUrl,
  assertValidChainId,
  assertValidAddress,
  assertValidBytes32,
  assertValidProposalId,
  assertValidTxHash,
  assertValidReasonCode,
  assertValidPositiveInt,
  validateBlockchainConfig,
};
