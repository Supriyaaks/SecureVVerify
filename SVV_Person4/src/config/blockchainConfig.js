const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");
const { ERROR_CODES, BlockchainServiceError } = require("../types/blockchain");
const { validateBlockchainConfig } = require("../utils/validation");

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const ENV_PATH = path.join(PROJECT_ROOT, ".env");
dotenv.config({ path: ENV_PATH });

const ARTIFACTS_DIR = path.join(PROJECT_ROOT, "artifacts", "contracts");

const ARTIFACT_PATHS = Object.freeze({
  VerificationProofRegistry: path.join(
    ARTIFACTS_DIR,
    "VerificationProofRegistry.sol",
    "VerificationProofRegistry.json"
  ),
  MultisigGovernance: path.join(
    ARTIFACTS_DIR,
    "MultisigGovernance.sol",
    "MultisigGovernance.json"
  ),
});

function loadContractArtifact(contractName) {
  const artifactPath = ARTIFACT_PATHS[contractName];
  if (!artifactPath) {
    throw new BlockchainServiceError(
      ERROR_CODES.MISSING_ARTIFACT,
      `Unknown contract artifact: ${contractName}`
    );
  }
  if (!fs.existsSync(artifactPath)) {
    throw new BlockchainServiceError(
      ERROR_CODES.MISSING_ARTIFACT,
      `Compiled artifact not found for ${contractName}. Run "npx hardhat compile" first.`,
      { contractName, artifactPath }
    );
  }

  const parsed = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  if (!Array.isArray(parsed.abi) || parsed.abi.length === 0) {
    throw new BlockchainServiceError(
      ERROR_CODES.MISSING_ARTIFACT,
      `Invalid or empty ABI in artifact for ${contractName}`,
      { contractName }
    );
  }
  return parsed;
}

function loadContractAbis() {
  return {
    VerificationProofRegistry: loadContractArtifact("VerificationProofRegistry").abi,
    MultisigGovernance: loadContractArtifact("MultisigGovernance").abi,
  };
}

/**
 * Loads and strictly validates blockchain configuration from env (or explicit overrides).
 * Never stores or returns private keys.
 */
function loadBlockchainConfig(overrides = {}, envSource = process.env) {
  const merged = {
    rpcUrl: overrides.rpcUrl ?? envSource.RPC_URL,
    chainId: overrides.chainId ?? envSource.CHAIN_ID,
    registryAddress: overrides.registryAddress ?? envSource.VERIFICATION_REGISTRY_ADDRESS,
    governanceAddress: overrides.governanceAddress ?? envSource.MULTISIG_GOVERNANCE_ADDRESS,
    txConfirmations: overrides.txConfirmations ?? envSource.TX_CONFIRMATIONS ?? 1,
    txTimeoutMs: overrides.txTimeoutMs ?? envSource.TX_TIMEOUT_MS ?? 60000,
    eventFromBlock: overrides.eventFromBlock ?? envSource.EVENT_FROM_BLOCK ?? 0,
  };

  const validated = validateBlockchainConfig(merged);
  const abis = loadContractAbis();

  return {
    ...validated,
    abis,
  };
}

module.exports = {
  ARTIFACT_PATHS,
  loadContractArtifact,
  loadContractAbis,
  loadBlockchainConfig,
};
