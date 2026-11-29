const { loadBlockchainConfig, loadContractAbis, loadContractArtifact } = require("../config/blockchainConfig");
const { networkConfig } = require("../config/network");
const providerService = require("./providerService");
const { TransactionManager, classifyEthersError, tryDecodeCustomError } = require("./transactionManager");
const { RegistryService } = require("./registryService");
const { GovernanceService } = require("./governanceService");
const {
  EventHistoryService,
  REGISTRY_AUDIT_EVENTS,
  GOVERNANCE_AUDIT_EVENTS,
  formatEventRecord,
} = require("./eventHistoryService");
const {
  Person3Adapter,
  validatePerson3Response,
  assertValidHttpUrl,
  EXPECTED_CONTRACT_VERSION,
} = require("./person3Adapter");
const {
  IntegrationWorkflowService,
  deriveNonSensitiveIdentifiers,
  buildIntegrationResponse,
} = require("./integrationWorkflow");
const validation = require("../utils/validation");
const types = require("../types/blockchain");

/**
 * Convenience factory that wires Provider, TransactionManager, RegistryService,
 * GovernanceService, and EventHistoryService from validated config.
 */
async function createBlockchainServices(configOverrides = {}, envSource = process.env) {
  const config = loadBlockchainConfig(configOverrides, envSource);
  const provider = providerService.createJsonRpcProvider(config.rpcUrl);
  await providerService.validateNetwork(provider, config.chainId, config.txTimeoutMs);

  const registryRead = providerService.getReadOnlyContract(
    config.registryAddress,
    config.abis.VerificationProofRegistry,
    provider
  );
  const governanceRead = providerService.getReadOnlyContract(
    config.governanceAddress,
    config.abis.MultisigGovernance,
    provider
  );

  const transactionManager = new TransactionManager({
    provider,
    expectedChainId: config.chainId,
    confirmations: config.txConfirmations,
    timeoutMs: config.txTimeoutMs,
    interfaces: [registryRead.interface, governanceRead.interface],
  });

  const registryService = new RegistryService({
    provider,
    registryAddress: config.registryAddress,
    abi: config.abis.VerificationProofRegistry,
    expectedChainId: config.chainId,
    confirmations: config.txConfirmations,
    timeoutMs: config.txTimeoutMs,
    transactionManager,
  });

  const governanceService = new GovernanceService({
    provider,
    governanceAddress: config.governanceAddress,
    abi: config.abis.MultisigGovernance,
    expectedChainId: config.chainId,
    confirmations: config.txConfirmations,
    timeoutMs: config.txTimeoutMs,
    transactionManager,
    extraInterfaces: [registryRead.interface],
  });

  const eventHistoryService = new EventHistoryService({
    provider,
    registryAddress: config.registryAddress,
    registryAbi: config.abis.VerificationProofRegistry,
    governanceAddress: config.governanceAddress,
    governanceAbi: config.abis.MultisigGovernance,
    defaultFromBlock: config.eventFromBlock,
  });

  return {
    config,
    provider,
    transactionManager,
    registryService,
    governanceService,
    eventHistoryService,
    destroy: () => provider.destroy?.(),
  };
}

module.exports = {
  loadBlockchainConfig,
  loadContractAbis,
  loadContractArtifact,
  networkConfig,
  providerService,
  TransactionManager,
  classifyEthersError,
  tryDecodeCustomError,
  RegistryService,
  GovernanceService,
  EventHistoryService,
  REGISTRY_AUDIT_EVENTS,
  GOVERNANCE_AUDIT_EVENTS,
  formatEventRecord,
  Person3Adapter,
  validatePerson3Response,
  assertValidHttpUrl,
  EXPECTED_CONTRACT_VERSION,
  IntegrationWorkflowService,
  deriveNonSensitiveIdentifiers,
  buildIntegrationResponse,
  createBlockchainServices,
  validation,
  types,
};
