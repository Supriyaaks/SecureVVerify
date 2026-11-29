const TX_STATES = Object.freeze({
  PENDING: "PENDING",
  SUBMITTED: "SUBMITTED",
  CONFIRMED: "CONFIRMED",
  FAILED: "FAILED",
});

const INTEGRATION_STATUSES = Object.freeze({
  NOT_SUBMITTED: "NOT_SUBMITTED",
  PROPOSAL_PENDING: "PROPOSAL_PENDING",
  AWAITING_APPROVALS: "AWAITING_APPROVALS",
  READY_FOR_EXECUTION: "READY_FOR_EXECUTION",
  TRANSACTION_SUBMITTED: "TRANSACTION_SUBMITTED",
  CONFIRMED: "CONFIRMED",
  FAILED: "FAILED",
});

const OPERATION_TYPES = Object.freeze({
  REGISTER_PROOF: 0,
  REVOKE_PROOF: 1,
});

const OPERATION_TYPE_LABELS = Object.freeze({
  0: "REGISTER_PROOF",
  1: "REVOKE_PROOF",
});

const PROPOSAL_STATES = Object.freeze({
  0: "PENDING",
  1: "READY_FOR_EXECUTION",
  2: "EXECUTED",
  3: "CANCELLED",
  4: "EXPIRED",
});

const ERROR_CODES = Object.freeze({
  INVALID_CONFIG: "INVALID_CONFIG",
  INVALID_INPUT: "INVALID_INPUT",
  WRONG_NETWORK: "WRONG_NETWORK",
  RPC_ERROR: "RPC_ERROR",
  TIMEOUT: "TIMEOUT",
  INSUFFICIENT_FUNDS: "INSUFFICIENT_FUNDS",
  NONCE_ERROR: "NONCE_ERROR",
  TX_REVERTED: "TX_REVERTED",
  DUPLICATE_SUBMISSION: "DUPLICATE_SUBMISSION",
  MISSING_ARTIFACT: "MISSING_ARTIFACT",
  PERSON3_UNAVAILABLE: "PERSON3_UNAVAILABLE",
  PERSON3_TIMEOUT: "PERSON3_TIMEOUT",
  PERSON3_HTTP_ERROR: "PERSON3_HTTP_ERROR",
  PERSON3_INVALID_RESPONSE: "PERSON3_INVALID_RESPONSE",
  INELIGIBLE_VERIFICATION: "INELIGIBLE_VERIFICATION",
  MISSING_COMMITMENT: "MISSING_COMMITMENT",
  DUPLICATE_VERIFICATION: "DUPLICATE_VERIFICATION",
  PROPOSAL_EXPIRED: "PROPOSAL_EXPIRED",
  APPROVAL_REJECTED: "APPROVAL_REJECTED",
  UNKNOWN_ERROR: "UNKNOWN_ERROR",
});

class BlockchainServiceError extends Error {
  /**
   * @param {string} code One of ERROR_CODES
   * @param {string} message Human-readable safe message (must never contain private keys or raw plates)
   * @param {Record<string, unknown>} [details] Safe diagnostic metadata
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = "BlockchainServiceError";
    this.code = code || ERROR_CODES.UNKNOWN_ERROR;
    this.details = details;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      details: this.details,
    };
  }
}

module.exports = {
  TX_STATES,
  INTEGRATION_STATUSES,
  OPERATION_TYPES,
  OPERATION_TYPE_LABELS,
  PROPOSAL_STATES,
  ERROR_CODES,
  BlockchainServiceError,
};
