const { ethers } = require("ethers");
const { TX_STATES, ERROR_CODES, BlockchainServiceError } = require("../types/blockchain");
const { assertValidTxHash, assertValidPositiveInt } = require("../utils/validation");
const { validateNetwork } = require("./providerService");

function tryDecodeCustomError(err, interfaces = []) {
  const data =
    err?.data ||
    err?.info?.error?.data ||
    err?.error?.data ||
    null;

  if (!data || typeof data !== "string" || !data.startsWith("0x")) {
    return null;
  }

  for (const iface of interfaces) {
    if (!iface || typeof iface.parseError !== "function") continue;
    try {
      const parsed = iface.parseError(data);
      if (parsed) {
        return {
          name: parsed.name,
          args: parsed.args ? parsed.args.map((a) => (typeof a === "bigint" ? a.toString() : a)) : [],
        };
      }
    } catch {
      // Ignore interface mismatch and continue checking other contract interfaces
    }
  }
  return null;
}

function classifyEthersError(err, interfaces = []) {
  if (err instanceof BlockchainServiceError) {
    return {
      code: err.code,
      message: err.message,
      details: err.details || {},
    };
  }

  const rawCode = err?.code || "";
  const rawMessage = String(err?.shortMessage || err?.message || "Unknown transaction error");
  const lower = rawMessage.toLowerCase();

  if (rawCode === "INSUFFICIENT_FUNDS" || lower.includes("insufficient funds")) {
    return {
      code: ERROR_CODES.INSUFFICIENT_FUNDS,
      message: "Insufficient funds to cover transaction value and gas",
      details: { ethersCode: rawCode || "INSUFFICIENT_FUNDS" },
    };
  }

  if (
    rawCode === "NONCE_EXPIRED" ||
    rawCode === "REPLACEMENT_UNDERPRICED" ||
    lower.includes("nonce too low") ||
    lower.includes("nonce has already been used") ||
    lower.includes("replacement transaction underpriced")
  ) {
    return {
      code: ERROR_CODES.NONCE_ERROR,
      message: `Transaction nonce conflict: ${rawMessage}`,
      details: { ethersCode: rawCode || "NONCE_ERROR" },
    };
  }

  if (rawCode === "TIMEOUT" || lower.includes("timed out") || lower.includes("timeout")) {
    return {
      code: ERROR_CODES.TIMEOUT,
      message: `Transaction confirmation timed out: ${rawMessage}`,
      details: { ethersCode: rawCode || "TIMEOUT" },
    };
  }

  if (
    rawCode === "NETWORK_ERROR" ||
    rawCode === "SERVER_ERROR" ||
    lower.includes("econnrefused") ||
    lower.includes("could not coalesce") ||
    lower.includes("network")
  ) {
    return {
      code: ERROR_CODES.RPC_ERROR,
      message: `RPC communication failure: ${rawMessage}`,
      details: { ethersCode: rawCode || "RPC_ERROR" },
    };
  }

  if (rawCode === "CALL_EXCEPTION" || lower.includes("revert")) {
    const decoded = tryDecodeCustomError(err, interfaces);
    return {
      code: ERROR_CODES.TX_REVERTED,
      message: decoded
        ? `Transaction reverted with ${decoded.name}(${decoded.args.join(", ")})`
        : `Transaction reverted: ${rawMessage}`,
      details: {
        ethersCode: rawCode || "CALL_EXCEPTION",
        ...(decoded ? { customError: decoded } : {}),
      },
    };
  }

  return {
    code: ERROR_CODES.UNKNOWN_ERROR,
    message: rawMessage,
    details: { ethersCode: rawCode || "UNKNOWN" },
  };
}

class TransactionManager {
  /**
   * @param {object} options
   * @param {import("ethers").Provider} options.provider
   * @param {number} options.expectedChainId
   * @param {number} [options.confirmations=1]
   * @param {number} [options.timeoutMs=60000]
   * @param {import("ethers").Interface[]} [options.interfaces=[]]
   */
  constructor({
    provider,
    expectedChainId,
    confirmations = 1,
    timeoutMs = 60000,
    interfaces = [],
  }) {
    if (!provider || typeof provider.getNetwork !== "function") {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_INPUT,
        "TransactionManager requires a valid provider"
      );
    }
    this.provider = provider;
    this.expectedChainId = Number(expectedChainId);
    this.confirmations = assertValidPositiveInt(confirmations, "confirmations", { min: 1, max: 64 });
    this.timeoutMs = assertValidPositiveInt(timeoutMs, "timeoutMs", { min: 50, max: 600000 });
    this.interfaces = interfaces;
    this._inFlightKeys = new Set();
    this._completedKeys = new Set();
  }

  /**
   * Submits a transaction, exposes txHash immediately via `onSubmitted`, waits for
   * confirmation receipt, validates `receipt.status === 1`, and returns a structured result.
   * Never reports CONFIRMED unless a valid receipt with status === 1 is received.
   */
  async submitAndConfirm({
    sendTx,
    confirmations = this.confirmations,
    timeoutMs = this.timeoutMs,
    idempotencyKey = null,
    onSubmitted = null,
    throwOnFailure = false,
  }) {
    if (typeof sendTx !== "function") {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_INPUT,
        "sendTx callback function is required"
      );
    }

    const reqConfirmations = assertValidPositiveInt(confirmations, "confirmations", { min: 1, max: 64 });
    const reqTimeoutMs = assertValidPositiveInt(timeoutMs, "timeoutMs", { min: 50, max: 600000 });

    if (idempotencyKey) {
      if (this._inFlightKeys.has(idempotencyKey) || this._completedKeys.has(idempotencyKey)) {
        const dupErr = {
          code: ERROR_CODES.DUPLICATE_SUBMISSION,
          message: `Duplicate transaction submission blocked for key: ${idempotencyKey}`,
          details: { idempotencyKey },
        };
        const failure = {
          success: false,
          confirmed: false,
          state: TX_STATES.FAILED,
          txHash: null,
          blockNumber: null,
          confirmations: 0,
          error: dupErr,
        };
        if (throwOnFailure) {
          throw new BlockchainServiceError(dupErr.code, dupErr.message, dupErr.details);
        }
        return failure;
      }
      this._inFlightKeys.add(idempotencyKey);
    }

    let txHash = null;
    try {
      await validateNetwork(this.provider, this.expectedChainId, reqTimeoutMs);

      const txResponse = await sendTx();
      if (!txResponse || typeof txResponse.hash !== "string" || typeof txResponse.wait !== "function") {
        throw new BlockchainServiceError(
          ERROR_CODES.RPC_ERROR,
          "Transaction submission did not return a valid TransactionResponse"
        );
      }

      txHash = txResponse.hash;

      if (typeof onSubmitted === "function") {
        await onSubmitted({
          state: TX_STATES.SUBMITTED,
          txHash,
        });
      }

      const receipt = await this._waitForReceiptWithTimeout(
        txResponse,
        reqConfirmations,
        reqTimeoutMs
      );

      if (!receipt) {
        const failure = {
          success: false,
          confirmed: false,
          state: TX_STATES.FAILED,
          txHash,
          blockNumber: null,
          confirmations: 0,
          error: {
            code: ERROR_CODES.TIMEOUT,
            message: "Transaction receipt was not obtained within timeout",
            details: { timeoutMs: reqTimeoutMs },
          },
        };
        if (throwOnFailure) {
          throw new BlockchainServiceError(
            failure.error.code,
            failure.error.message,
            failure.error.details
          );
        }
        return failure;
      }

      if (Number(receipt.status) !== 1) {
        const failure = {
          success: false,
          confirmed: false,
          state: TX_STATES.FAILED,
          txHash: receipt.hash || txHash,
          blockNumber: receipt.blockNumber ?? null,
          confirmations: 0,
          receipt,
          error: {
            code: ERROR_CODES.TX_REVERTED,
            message: `Transaction mined but reverted (receipt status=${receipt.status})`,
            details: { receiptStatus: receipt.status, blockNumber: receipt.blockNumber },
          },
        };
        if (throwOnFailure) {
          throw new BlockchainServiceError(
            failure.error.code,
            failure.error.message,
            failure.error.details
          );
        }
        return failure;
      }

      if (idempotencyKey) {
        this._completedKeys.add(idempotencyKey);
      }

      return {
        success: true,
        confirmed: true,
        state: TX_STATES.CONFIRMED,
        txHash: receipt.hash || txHash,
        blockNumber: receipt.blockNumber,
        confirmations: reqConfirmations,
        gasUsed: receipt.gasUsed ? receipt.gasUsed.toString() : null,
        receipt,
        error: null,
      };
    } catch (err) {
      const classified = classifyEthersError(err, this.interfaces);
      const failure = {
        success: false,
        confirmed: false,
        state: TX_STATES.FAILED,
        txHash,
        blockNumber: err?.receipt?.blockNumber ?? null,
        confirmations: 0,
        error: classified,
      };
      if (throwOnFailure) {
        throw new BlockchainServiceError(classified.code, classified.message, classified.details);
      }
      return failure;
    } finally {
      if (idempotencyKey) {
        this._inFlightKeys.delete(idempotencyKey);
      }
    }
  }

  async _waitForReceiptWithTimeout(txResponse, confirmations, timeoutMs) {
    let timerId;
    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        reject(
          new BlockchainServiceError(
            ERROR_CODES.TIMEOUT,
            `Timed out waiting ${timeoutMs}ms for ${confirmations} confirmation(s)`,
            { txHash: txResponse.hash, timeoutMs, confirmations }
          )
        );
      }, timeoutMs);
    });

    try {
      return await Promise.race([txResponse.wait(confirmations), timeoutPromise]);
    } finally {
      if (timerId) {
        clearTimeout(timerId);
      }
    }
  }

  /**
   * Inspects the on-chain receipt status for a previously submitted transaction hash.
   */
  async getTransactionStatus(txHash) {
    const validHash = assertValidTxHash(txHash);
    let receipt;
    try {
      receipt = await this.provider.getTransactionReceipt(validHash);
    } catch (err) {
      throw new BlockchainServiceError(
        ERROR_CODES.RPC_ERROR,
        `Failed to fetch transaction receipt: ${err.message}`,
        { txHash: validHash }
      );
    }

    if (!receipt) {
      let pendingTx = null;
      try {
        pendingTx = await this.provider.getTransaction(validHash);
      } catch {
        pendingTx = null;
      }
      return {
        txHash: validHash,
        state: pendingTx ? TX_STATES.SUBMITTED : TX_STATES.PENDING,
        confirmed: false,
        blockNumber: null,
        status: null,
      };
    }

    const ok = Number(receipt.status) === 1;
    return {
      txHash: validHash,
      state: ok ? TX_STATES.CONFIRMED : TX_STATES.FAILED,
      confirmed: ok,
      blockNumber: receipt.blockNumber,
      status: Number(receipt.status),
      gasUsed: receipt.gasUsed ? receipt.gasUsed.toString() : null,
    };
  }
}

module.exports = {
  TransactionManager,
  classifyEthersError,
  tryDecodeCustomError,
};
