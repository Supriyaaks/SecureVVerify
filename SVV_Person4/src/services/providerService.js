const { ethers } = require("ethers");
const { ERROR_CODES, BlockchainServiceError } = require("../types/blockchain");
const {
  assertValidRpcUrl,
  assertValidChainId,
  assertValidAddress,
  assertNonEmptyString,
} = require("../utils/validation");

function withTimeout(promise, timeoutMs, label) {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(
        new BlockchainServiceError(
          ERROR_CODES.TIMEOUT,
          `${label} timed out after ${timeoutMs}ms`,
          { timeoutMs }
        )
      );
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId) {
      clearTimeout(timerId);
    }
  });
}

function createJsonRpcProvider(rpcUrl) {
  const validUrl = assertValidRpcUrl(rpcUrl);
  return new ethers.JsonRpcProvider(validUrl);
}

async function validateNetwork(provider, expectedChainId, timeoutMs = 10000) {
  if (!provider || typeof provider.getNetwork !== "function") {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "A valid Ethers provider is required"
    );
  }
  const expected = assertValidChainId(expectedChainId, "expectedChainId");

  let network;
  try {
    network = await withTimeout(provider.getNetwork(), timeoutMs, "Provider getNetwork");
  } catch (err) {
    if (err instanceof BlockchainServiceError) {
      throw err;
    }
    throw new BlockchainServiceError(
      ERROR_CODES.RPC_ERROR,
      `Failed to query network from RPC provider: ${err.message}`,
      { cause: err.code || "RPC_UNREACHABLE" }
    );
  }

  const actualChainId = Number(network.chainId);
  if (actualChainId !== expected) {
    throw new BlockchainServiceError(
      ERROR_CODES.WRONG_NETWORK,
      `Connected to wrong chain ID: expected ${expected}, got ${actualChainId}`,
      { expectedChainId: expected, actualChainId }
    );
  }

  return {
    chainId: actualChainId,
    name: network.name,
  };
}

async function checkConnectivity(provider, expectedChainId, timeoutMs = 10000) {
  const network = await validateNetwork(provider, expectedChainId, timeoutMs);
  let blockNumber;
  try {
    blockNumber = await withTimeout(
      provider.getBlockNumber(),
      timeoutMs,
      "Provider getBlockNumber"
    );
  } catch (err) {
    if (err instanceof BlockchainServiceError) {
      throw err;
    }
    throw new BlockchainServiceError(
      ERROR_CODES.RPC_ERROR,
      `Failed to query block number: ${err.message}`,
      { cause: err.code || "RPC_ERROR" }
    );
  }

  return {
    connected: true,
    chainId: network.chainId,
    networkName: network.name,
    blockNumber,
  };
}

/**
 * Creates an Ethers Wallet signer bound to `provider`.
 * Never includes private key material in error messages or returned metadata.
 */
function createSignerFromPrivateKey(privateKey, provider) {
  const trimmed = assertNonEmptyString(privateKey, "privateKey");
  if (!provider || typeof provider.getNetwork !== "function") {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "A valid Ethers provider is required to bind signer"
    );
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(trimmed)) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "privateKey must be a 0x-prefixed 32-byte hex string"
    );
  }

  try {
    return new ethers.Wallet(trimmed, provider);
  } catch {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "Failed to construct wallet signer from supplied key"
    );
  }
}

async function getWalletAddress(signer) {
  if (!signer || typeof signer.getAddress !== "function") {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "A valid Ethers signer is required"
    );
  }
  const address = await signer.getAddress();
  return assertValidAddress(address, "signerAddress");
}

function getReadOnlyContract(contractAddress, abi, provider) {
  const validAddress = assertValidAddress(contractAddress, "contractAddress");
  if (!Array.isArray(abi) || abi.length === 0) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "Contract ABI array is required"
    );
  }
  if (!provider || typeof provider.call !== "function") {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "A valid read-only Ethers provider is required"
    );
  }
  return new ethers.Contract(validAddress, abi, provider);
}

function getSignedContract(contractAddress, abi, signer) {
  const validAddress = assertValidAddress(contractAddress, "contractAddress");
  if (!Array.isArray(abi) || abi.length === 0) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "Contract ABI array is required"
    );
  }
  if (
    !signer ||
    typeof signer.getAddress !== "function" ||
    typeof signer.sendTransaction !== "function" ||
    !signer.provider
  ) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_INPUT,
      "A valid Ethers signer connected to a provider is required for write operations"
    );
  }
  return new ethers.Contract(validAddress, abi, signer);
}

module.exports = {
  withTimeout,
  createJsonRpcProvider,
  validateNetwork,
  checkConnectivity,
  createSignerFromPrivateKey,
  getWalletAddress,
  getReadOnlyContract,
  getSignedContract,
};
