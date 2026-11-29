const { ERROR_CODES, BlockchainServiceError } = require("../types/blockchain");
const { assertNonEmptyString, assertValidPositiveInt } = require("../utils/validation");

const EXPECTED_CONTRACT_VERSION = "SVV-P3-P4-v1.0";

const PERSON3_SUPPORTED_CLASSIFICATIONS = Object.freeze([
  "VALID_VEHICLE",
  "INVALID_REGISTRATION",
  "REVOKED_REGISTRATION",
  "UNREGISTERED_VEHICLE",
  "INVALID_STRUCTURE",
  "SYSTEM_ERROR",
  "UNKNOWN_STATUS",
  "OCR_EXTRACTION_FAILED",
  "DATABASE_UNAVAILABLE",
]);

const PERSON3_SUPPORTED_STATUSES = Object.freeze([
  "VALID",
  "INVALID",
  "NOT_FOUND",
  "MALFORMED",
  "ERROR",
]);

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const HEX_32_REGEX = /^[0-9a-fA-F]{32}$/;
const ISO_TZ_REGEX = /(?:Z|[+-]\d{2}:\d{2})$/;

function assertValidHttpUrl(urlStr, fieldName = "PERSON3_API_BASE_URL") {
  const trimmed = assertNonEmptyString(urlStr, fieldName);
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_CONFIG,
      `${fieldName} must be a valid HTTP/HTTPS URL`,
      { field: fieldName }
    );
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new BlockchainServiceError(
      ERROR_CODES.INVALID_CONFIG,
      `${fieldName} must use http or https protocol`,
      { field: fieldName }
    );
  }
  return trimmed.replace(/\/+$/, "");
}

/**
 * Strictly validates a Person 3 `Person4VerificationOutput` payload against `SVV-P3-P4-v1.0`.
 * Never logs or exposes `person2_response.registration_number` in error messages.
 */
function validatePerson3Response(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      "Person 3 response must be a JSON object"
    );
  }

  if (payload.contract_version !== EXPECTED_CONTRACT_VERSION) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      `Unsupported Person 3 contract_version: expected ${EXPECTED_CONTRACT_VERSION}`,
      { receivedVersion: String(payload.contract_version || "") }
    );
  }

  const p2 = payload.person2_response;
  if (!p2 || typeof p2 !== "object" || Array.isArray(p2)) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      "Missing or invalid person2_response object in Person 3 response"
    );
  }

  for (const field of [
    "registration_number",
    "classification",
    "verification_status",
    "message",
    "timestamp",
    "correlation_id",
  ]) {
    if (typeof p2[field] !== "string") {
      throw new BlockchainServiceError(
        ERROR_CODES.PERSON3_INVALID_RESPONSE,
        `person2_response.${field} must be a string`,
        { field }
      );
    }
  }

  if (!p2.correlation_id.trim()) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      "person2_response.correlation_id must not be empty"
    );
  }

  if (!PERSON3_SUPPORTED_CLASSIFICATIONS.includes(p2.classification)) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      `Unsupported person2_response.classification: ${p2.classification}`,
      { classification: p2.classification }
    );
  }

  if (!PERSON3_SUPPORTED_STATUSES.includes(p2.verification_status)) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      `Unsupported person2_response.verification_status: ${p2.verification_status}`,
      { verificationStatus: p2.verification_status }
    );
  }

  const parsedTs = Date.parse(p2.timestamp);
  if (Number.isNaN(parsedTs) || !ISO_TZ_REGEX.test(p2.timestamp.trim())) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      "person2_response.timestamp must be a timezone-aware ISO-8601 string"
    );
  }

  if (typeof payload.masked_plate !== "string" || !payload.masked_plate.trim()) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      "masked_plate must be a non-empty string"
    );
  }

  const pm = payload.proof_metadata;
  if (!pm || typeof pm !== "object" || Array.isArray(pm)) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      "Missing or invalid proof_metadata object"
    );
  }

  if (pm.protected_identifier !== null && pm.protected_identifier !== undefined) {
    const pid = pm.protected_identifier;
    if (
      typeof pid !== "object" ||
      typeof pid.protected_identifier !== "string" ||
      !HEX_64_REGEX.test(pid.protected_identifier.trim())
    ) {
      throw new BlockchainServiceError(
        ERROR_CODES.PERSON3_INVALID_RESPONSE,
        "proof_metadata.protected_identifier.protected_identifier must be 64 hex chars"
      );
    }
  }

  if (pm.commitment !== null && pm.commitment !== undefined) {
    const comm = pm.commitment;
    if (
      typeof comm !== "object" ||
      typeof comm.commitment_hash !== "string" ||
      !HEX_64_REGEX.test(comm.commitment_hash.trim())
    ) {
      throw new BlockchainServiceError(
        ERROR_CODES.PERSON3_INVALID_RESPONSE,
        "proof_metadata.commitment.commitment_hash must be 64 hex chars"
      );
    }
    if (comm.algorithm !== undefined && comm.algorithm !== "SHA-256") {
      throw new BlockchainServiceError(
        ERROR_CODES.PERSON3_INVALID_RESPONSE,
        `Unsupported commitment algorithm: ${comm.algorithm}`
      );
    }
  }

  if (pm.nonce !== null && pm.nonce !== undefined) {
    const nonce = pm.nonce;
    if (
      typeof nonce !== "object" ||
      typeof nonce.session_nonce !== "string" ||
      !HEX_32_REGEX.test(nonce.session_nonce.trim())
    ) {
      throw new BlockchainServiceError(
        ERROR_CODES.PERSON3_INVALID_RESPONSE,
        "proof_metadata.nonce.session_nonce must be 32 hex chars"
      );
    }
  }

  const br = payload.blockchain_record;
  if (!br || typeof br !== "object" || Array.isArray(br)) {
    throw new BlockchainServiceError(
      ERROR_CODES.PERSON3_INVALID_RESPONSE,
      "Missing or invalid blockchain_record object"
    );
  }

  return payload;
}

class Person3Adapter {
  /**
   * @param {object} [options]
   * @param {string} [options.baseUrl]
   * @param {number} [options.timeoutMs=15000]
   * @param {Function} [options.fetchImpl]
   */
  constructor({
    baseUrl = process.env.PERSON3_API_BASE_URL || "http://127.0.0.1:8002",
    timeoutMs = process.env.PERSON3_TIMEOUT_MS ?? 15000,
    fetchImpl = globalThis.fetch,
  } = {}) {
    this.baseUrl = assertValidHttpUrl(baseUrl, "PERSON3_API_BASE_URL");
    this.timeoutMs = assertValidPositiveInt(timeoutMs, "PERSON3_TIMEOUT_MS", {
      min: 50,
      max: 120000,
    });
    if (typeof fetchImpl !== "function") {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_CONFIG,
        "A valid fetch implementation is required for Person3Adapter"
      );
    }
    this.fetchImpl = fetchImpl;
  }

  async verifyManual(registrationNumber, { correlationHeader = null } = {}) {
    const plate = assertNonEmptyString(registrationNumber, "registration_number");
    const payload = await this._requestJson(
      "POST",
      "/api/v1/privacy/verify/manual",
      { registration_number: plate },
      correlationHeader
    );
    return validatePerson3Response(payload);
  }

  async verifyOcr(
    { registration_number, confidence_score = null, image_id = null },
    { correlationHeader = null } = {}
  ) {
    const plate = assertNonEmptyString(registration_number, "registration_number");
    const body = {
      registration_number: plate,
      ...(confidence_score !== null && confidence_score !== undefined
        ? { confidence_score }
        : {}),
      ...(image_id !== null && image_id !== undefined ? { image_id } : {}),
    };
    const payload = await this._requestJson(
      "POST",
      "/api/v1/privacy/verify/ocr",
      body,
      correlationHeader
    );
    return validatePerson3Response(payload);
  }

  async checkHealth() {
    return this._requestJson("GET", "/health");
  }

  async checkReadiness() {
    return this._requestJson("GET", "/ready");
  }

  async _requestJson(method, routePath, body = null, correlationHeader = null) {
    const url = `${this.baseUrl}${routePath}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers = { Accept: "application/json" };
    if (body !== null) {
      headers["Content-Type"] = "application/json";
    }
    if (correlationHeader) {
      headers["X-Correlation-ID"] = String(correlationHeader);
    }

    let response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      if (err?.name === "AbortError") {
        throw new BlockchainServiceError(
          ERROR_CODES.PERSON3_TIMEOUT,
          `Person 3 request to ${routePath} timed out after ${this.timeoutMs}ms`,
          { routePath, timeoutMs: this.timeoutMs }
        );
      }
      throw new BlockchainServiceError(
        ERROR_CODES.PERSON3_UNAVAILABLE,
        `Unable to connect to Person 3 service at ${routePath}: ${err?.message || "connection failed"}`,
        { routePath }
      );
    } finally {
      clearTimeout(timer);
    }

    let parsed;
    try {
      parsed = await response.json();
    } catch {
      throw new BlockchainServiceError(
        ERROR_CODES.PERSON3_INVALID_RESPONSE,
        `Person 3 returned invalid JSON (HTTP ${response.status})`,
        { status: response.status, routePath }
      );
    }

    if (!response.ok) {
      throw new BlockchainServiceError(
        ERROR_CODES.PERSON3_HTTP_ERROR,
        `Person 3 returned HTTP ${response.status}: ${parsed?.detail || "request failed"}`,
        { status: response.status, routePath }
      );
    }

    return parsed;
  }
}

module.exports = {
  Person3Adapter,
  validatePerson3Response,
  assertValidHttpUrl,
  EXPECTED_CONTRACT_VERSION,
  PERSON3_SUPPORTED_CLASSIFICATIONS,
  PERSON3_SUPPORTED_STATUSES,
};
