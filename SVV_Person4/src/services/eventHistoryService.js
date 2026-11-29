const {
  ERROR_CODES,
  OPERATION_TYPE_LABELS,
  BlockchainServiceError,
} = require("../types/blockchain");
const {
  assertValidAddress,
  assertValidBytes32,
  assertValidPositiveInt,
} = require("../utils/validation");
const { getReadOnlyContract } = require("./providerService");

const REGISTRY_AUDIT_EVENTS = Object.freeze([
  "ProofRegistered",
  "ProofRevoked",
  "ProofVerified",
]);

const PROPOSAL_SCOPED_GOVERNANCE_EVENTS = Object.freeze([
  "ProposalCreated",
  "ApprovalReceived",
  "ProposalReadyForExecution",
  "ProposalExecuted",
  "ProposalCancelled",
  "ProposalExpired",
]);

const GOVERNANCE_AUDIT_EVENTS = Object.freeze([
  ...PROPOSAL_SCOPED_GOVERNANCE_EVENTS,
  "ApproverConfigured",
]);

function normalizeValue(val) {
  if (typeof val === "bigint") {
    return val.toString();
  }
  return val;
}

function formatEventRecord(contractLabel, eventLog) {
  const fragment = eventLog?.fragment;
  const eventName = fragment?.name || eventLog?.eventName || "UnknownEvent";
  const args = {};

  if (fragment && Array.isArray(fragment.inputs) && eventLog?.args) {
    fragment.inputs.forEach((input, idx) => {
      const key = input.name || `arg${idx}`;
      let val = normalizeValue(eventLog.args[idx]);
      if (key === "operationType" && OPERATION_TYPE_LABELS[Number(val)]) {
        args.operationTypeLabel = OPERATION_TYPE_LABELS[Number(val)];
      }
      args[key] = val;
    });
  }

  const logIndex = eventLog?.index ?? eventLog?.logIndex ?? 0;
  const txHash = typeof eventLog?.transactionHash === "string" ? eventLog.transactionHash : "";

  return {
    id: `${txHash.toLowerCase()}:${logIndex}`,
    contract: contractLabel,
    eventName,
    blockNumber: eventLog?.blockNumber ?? 0,
    transactionIndex: eventLog?.transactionIndex ?? 0,
    logIndex,
    transactionHash: txHash || null,
    args,
  };
}

class EventHistoryService {
  /**
   * @param {object} options
   * @param {import("ethers").Provider} options.provider
   * @param {string} options.registryAddress
   * @param {Array} options.registryAbi
   * @param {string} options.governanceAddress
   * @param {Array} options.governanceAbi
   * @param {number} [options.defaultFromBlock=0]
   */
  constructor({
    provider,
    registryAddress,
    registryAbi,
    governanceAddress,
    governanceAbi,
    defaultFromBlock = 0,
  }) {
    this.provider = provider;
    this.registryAddress = assertValidAddress(registryAddress, "registryAddress");
    this.governanceAddress = assertValidAddress(governanceAddress, "governanceAddress");
    this.registryContract = getReadOnlyContract(this.registryAddress, registryAbi, this.provider);
    this.governanceContract = getReadOnlyContract(
      this.governanceAddress,
      governanceAbi,
      this.provider
    );
    this.defaultFromBlock = assertValidPositiveInt(defaultFromBlock, "defaultFromBlock", { min: 0 });
    this._seenLiveEvents = new Set();
  }

  _validateEventNames(contract, requestedNames, allowedList) {
    const names = requestedNames && requestedNames.length > 0 ? requestedNames : allowedList;
    for (const name of names) {
      if (!allowedList.includes(name) || !contract.interface.getEvent(name)) {
        throw new BlockchainServiceError(
          ERROR_CODES.INVALID_INPUT,
          `Unsupported or unknown contract event: ${name}`,
          { eventName: name }
        );
      }
    }
    return names;
  }

  async queryRegistryEvents({
    eventNames = REGISTRY_AUDIT_EVENTS,
    fromBlock = this.defaultFromBlock,
    toBlock = "latest",
    verificationId = null,
    maxBlockRange = null,
  } = {}) {
    const names = this._validateEventNames(
      this.registryContract,
      eventNames,
      REGISTRY_AUDIT_EVENTS
    );
    const validFrom = assertValidPositiveInt(fromBlock, "fromBlock", { min: 0 });
    const filterId = verificationId
      ? assertValidBytes32(verificationId, "verificationId")
      : null;

    return this._queryContractEvents({
      contract: this.registryContract,
      contractLabel: "VerificationProofRegistry",
      eventNames: names,
      fromBlock: validFrom,
      toBlock,
      indexedArg1: filterId,
      maxBlockRange,
    });
  }

  async queryGovernanceEvents({
    eventNames = null,
    fromBlock = this.defaultFromBlock,
    toBlock = "latest",
    proposalId = null,
    maxBlockRange = null,
  } = {}) {
    const filterProposalId = proposalId
      ? assertValidBytes32(proposalId, "proposalId")
      : null;

    const defaultList = filterProposalId
      ? PROPOSAL_SCOPED_GOVERNANCE_EVENTS
      : GOVERNANCE_AUDIT_EVENTS;
    const names = this._validateEventNames(
      this.governanceContract,
      eventNames || defaultList,
      GOVERNANCE_AUDIT_EVENTS
    );

    if (filterProposalId && names.includes("ApproverConfigured")) {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_INPUT,
        "ApproverConfigured cannot be filtered by proposalId",
        { eventName: "ApproverConfigured" }
      );
    }

    const validFrom = assertValidPositiveInt(fromBlock, "fromBlock", { min: 0 });

    return this._queryContractEvents({
      contract: this.governanceContract,
      contractLabel: "MultisigGovernance",
      eventNames: names,
      fromBlock: validFrom,
      toBlock,
      indexedArg1: filterProposalId,
      maxBlockRange,
    });
  }

  async queryAllAuditEvents({
    fromBlock = this.defaultFromBlock,
    toBlock = "latest",
    maxBlockRange = null,
  } = {}) {
    const [regEvents, govEvents] = await Promise.all([
      this.queryRegistryEvents({ fromBlock, toBlock, maxBlockRange }),
      this.queryGovernanceEvents({ fromBlock, toBlock, maxBlockRange }),
    ]);

    return this.deduplicateAndSort([...regEvents, ...govEvents]);
  }

  deduplicateAndSort(events) {
    const seen = new Set();
    const unique = [];
    for (const ev of events) {
      const key = ev.id || `${(ev.transactionHash || "").toLowerCase()}:${ev.logIndex}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(ev);
      }
    }
    unique.sort((a, b) => {
      if (a.blockNumber !== b.blockNumber) return a.blockNumber - b.blockNumber;
      if (a.transactionIndex !== b.transactionIndex) return a.transactionIndex - b.transactionIndex;
      return a.logIndex - b.logIndex;
    });
    return unique;
  }

  async _queryContractEvents({
    contract,
    contractLabel,
    eventNames,
    fromBlock,
    toBlock,
    indexedArg1 = null,
    maxBlockRange = null,
  }) {
    let resolvedEndBlock = toBlock;
    if (toBlock !== "latest") {
      resolvedEndBlock = assertValidPositiveInt(toBlock, "toBlock", { min: 0 });
      if (fromBlock > resolvedEndBlock) {
        throw new BlockchainServiceError(
          ERROR_CODES.INVALID_INPUT,
          "fromBlock cannot exceed toBlock",
          { fromBlock, toBlock: resolvedEndBlock }
        );
      }
    }

    const ranges = [];
    if (maxBlockRange !== null && maxBlockRange !== undefined) {
      const chunkSize = assertValidPositiveInt(maxBlockRange, "maxBlockRange", { min: 1 });
      const upper =
        resolvedEndBlock === "latest"
          ? await this.provider.getBlockNumber()
          : resolvedEndBlock;
      if (fromBlock > upper) {
        return [];
      }
      for (let start = fromBlock; start <= upper; start += chunkSize) {
        ranges.push([start, Math.min(start + chunkSize - 1, upper)]);
      }
    } else {
      ranges.push([fromBlock, resolvedEndBlock]);
    }

    const collected = [];
    try {
      for (const name of eventNames) {
        const filterFactory = contract.filters[name];
        if (typeof filterFactory !== "function") {
          throw new BlockchainServiceError(
            ERROR_CODES.INVALID_INPUT,
            `Event filter unavailable for ${name}`
          );
        }
        const filter =
          indexedArg1 && name !== "ApproverConfigured"
            ? filterFactory(indexedArg1)
            : filterFactory();

        for (const [rangeStart, rangeEnd] of ranges) {
          const logs = await contract.queryFilter(filter, rangeStart, rangeEnd);
          for (const log of logs) {
            collected.push(formatEventRecord(contractLabel, log));
          }
        }
      }
    } catch (err) {
      if (err instanceof BlockchainServiceError) {
        throw err;
      }
      throw new BlockchainServiceError(
        ERROR_CODES.RPC_ERROR,
        `Failed to query ${contractLabel} events: ${err.message}`,
        { contract: contractLabel }
      );
    }

    return this.deduplicateAndSort(collected);
  }

  /**
   * Subscribes to live contract events with deduplication and provider disconnect/error handling.
   * Returns an `unsubscribe()` function to remove all listeners cleanly.
   */
  subscribeEvents({
    onEvent,
    onError = null,
    registryEvents = REGISTRY_AUDIT_EVENTS,
    governanceEvents = GOVERNANCE_AUDIT_EVENTS,
  }) {
    if (typeof onEvent !== "function") {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_INPUT,
        "onEvent callback function is required"
      );
    }

    const regNames = this._validateEventNames(
      this.registryContract,
      registryEvents,
      REGISTRY_AUDIT_EVENTS
    );
    const govNames = this._validateEventNames(
      this.governanceContract,
      governanceEvents,
      GOVERNANCE_AUDIT_EVENTS
    );

    const activeListeners = [];

    const attach = (contract, contractLabel, eventName) => {
      const handler = (...args) => {
        const payload = args[args.length - 1];
        this._dispatchLiveEvent(contractLabel, contract, eventName, payload, args.slice(0, -1), onEvent);
      };
      contract.on(eventName, handler);
      activeListeners.push({ contract, eventName, handler });
    };

    for (const name of regNames) {
      attach(this.registryContract, "VerificationProofRegistry", name);
    }
    for (const name of govNames) {
      attach(this.governanceContract, "MultisigGovernance", name);
    }

    const providerErrorHandler = (err) => {
      const wrapped = new BlockchainServiceError(
        ERROR_CODES.RPC_ERROR,
        `Provider connection/listener error: ${err?.message || "disconnected"}`,
        { cause: err?.code || "PROVIDER_ERROR" }
      );
      if (typeof onError === "function") {
        onError(wrapped);
      }
    };

    if (typeof this.provider.on === "function") {
      this.provider.on("error", providerErrorHandler);
    }

    return async () => {
      for (const item of activeListeners) {
        await item.contract.off(item.eventName, item.handler);
      }
      if (typeof this.provider.off === "function") {
        this.provider.off("error", providerErrorHandler);
      }
    };
  }

  _dispatchLiveEvent(contractLabel, contract, eventName, payload, fallbackArgs, onEvent) {
    const log = payload?.log || payload;
    const formatted = formatEventRecord(contractLabel, {
      ...log,
      fragment: payload?.fragment || contract.interface.getEvent(eventName),
      args: payload?.args || fallbackArgs || [],
    });
    if (this._seenLiveEvents.has(formatted.id)) {
      return false;
    }
    this._seenLiveEvents.add(formatted.id);
    onEvent(formatted);
    return true;
  }
}

module.exports = {
  EventHistoryService,
  REGISTRY_AUDIT_EVENTS,
  GOVERNANCE_AUDIT_EVENTS,
  formatEventRecord,
};
