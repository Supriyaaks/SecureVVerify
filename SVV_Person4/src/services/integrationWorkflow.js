const { ethers } = require("ethers");
const {
  INTEGRATION_STATUSES,
  OPERATION_TYPES,
  ERROR_CODES,
  BlockchainServiceError,
} = require("../types/blockchain");
const { assertValidBytes32 } = require("../utils/validation");
const { validatePerson3Response } = require("./person3Adapter");

const ELIGIBLE_CLASSIFICATION = "VALID_VEHICLE";
const ELIGIBLE_STATUS = "VALID";
const REQUIRED_APPROVALS = 2;

/**
 * Derives deterministic non-sensitive verificationId and proposalNonce from Person 3 fields.
 * NEVER uses person2_response.registration_number.
 */
function deriveNonSensitiveIdentifiers({ correlationId, protectedIdentifier, sessionNonce }) {
  const verificationId = ethers.keccak256(
    ethers.toUtf8Bytes(
      `SVV-VERIFICATION-ID-v1|${correlationId}|${protectedIdentifier}|${sessionNonce}`
    )
  );
  const proposalNonce = ethers.keccak256(
    ethers.toUtf8Bytes(`SVV-PROPOSAL-NONCE-v1|${verificationId}|${sessionNonce}`)
  );
  return {
    verificationId,
    proposalNonce,
  };
}

function buildIntegrationResponse({
  verification_id = null,
  correlation_id = null,
  masked_plate = null,
  upstream_classification = null,
  upstream_verification_status = null,
  blockchain_status = INTEGRATION_STATUSES.NOT_SUBMITTED,
  commitment_hash = null,
  proposal_id = null,
  operation_hash = null,
  approval_count = 0,
  required_approvals = REQUIRED_APPROVALS,
  transaction_hash = null,
  block_number = null,
  transaction_confirmed = false,
  error_code = null,
  message = "",
}) {
  return {
    verification_id,
    correlation_id,
    masked_plate,
    upstream_classification,
    upstream_verification_status,
    blockchain_status,
    commitment_hash,
    proposal_id,
    operation_hash,
    approval_count,
    required_approvals,
    transaction_hash,
    block_number,
    transaction_confirmed,
    error_code,
    message,
  };
}

class IntegrationWorkflowService {
  /**
   * @param {object} options
   * @param {import("./person3Adapter").Person3Adapter} [options.person3Adapter]
   * @param {import("./registryService").RegistryService} options.registryService
   * @param {import("./governanceService").GovernanceService} options.governanceService
   * @param {import("./transactionManager").TransactionManager} options.transactionManager
   */
  constructor({
    person3Adapter = null,
    registryService,
    governanceService,
    transactionManager,
  }) {
    if (!registryService || !governanceService || !transactionManager) {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_CONFIG,
        "IntegrationWorkflowService requires registryService, governanceService, and transactionManager"
      );
    }
    this.person3Adapter = person3Adapter;
    this.registryService = registryService;
    this.governanceService = governanceService;
    this.transactionManager = transactionManager;
    this._submittedExecutionTxs = new Map();
  }

  /**
   * Validates Person 3 response, checks eligibility, extracts exact SHA-256 commitment
   * (prepending 0x without re-hashing), and derives non-sensitive verificationId & proposalNonce.
   */
  prepareFromPerson3Response(person3Output, { nowMs = Date.now() } = {}) {
    const validated = validatePerson3Response(person3Output);
    const p2 = validated.person2_response;
    const pm = validated.proof_metadata;

    const baseCtx = {
      correlation_id: p2.correlation_id,
      masked_plate: validated.masked_plate,
      upstream_classification: p2.classification,
      upstream_verification_status: p2.verification_status,
    };

    if (p2.classification !== ELIGIBLE_CLASSIFICATION || p2.verification_status !== ELIGIBLE_STATUS) {
      return {
        eligible: false,
        response: buildIntegrationResponse({
          ...baseCtx,
          blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
          error_code: ERROR_CODES.INELIGIBLE_VERIFICATION,
          message: `Upstream outcome (${p2.classification}/${p2.verification_status}) is not eligible for blockchain proof registration`,
        }),
      };
    }

    if (!pm.commitment || !pm.commitment.commitment_hash) {
      return {
        eligible: false,
        response: buildIntegrationResponse({
          ...baseCtx,
          blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
          error_code: ERROR_CODES.MISSING_COMMITMENT,
          message: "Person 3 response is missing proof_metadata.commitment.commitment_hash",
        }),
      };
    }

    if (!pm.protected_identifier || !pm.protected_identifier.protected_identifier) {
      return {
        eligible: false,
        response: buildIntegrationResponse({
          ...baseCtx,
          blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
          error_code: ERROR_CODES.INELIGIBLE_VERIFICATION,
          message: "Person 3 response is missing proof_metadata.protected_identifier",
        }),
      };
    }

    if (!pm.nonce || !pm.nonce.session_nonce || pm.nonce.is_consumed !== true) {
      return {
        eligible: false,
        response: buildIntegrationResponse({
          ...baseCtx,
          blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
          error_code: ERROR_CODES.INELIGIBLE_VERIFICATION,
          message: "Person 3 session nonce is missing or not atomically consumed",
        }),
      };
    }

    if (pm.nonce.expires_at) {
      const expiresMs = Date.parse(pm.nonce.expires_at);
      if (Number.isNaN(expiresMs) || nowMs >= expiresMs) {
        return {
          eligible: false,
          response: buildIntegrationResponse({
            ...baseCtx,
            blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
            error_code: ERROR_CODES.INELIGIBLE_VERIFICATION,
            message: "Person 3 session nonce has expired",
          }),
        };
      }
    }

    let commitmentHash;
    try {
      commitmentHash = assertValidBytes32(
        `0x${pm.commitment.commitment_hash.trim().toLowerCase()}`,
        "commitment_hash"
      );
    } catch (err) {
      return {
        eligible: false,
        response: buildIntegrationResponse({
          ...baseCtx,
          blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
          error_code: ERROR_CODES.INVALID_INPUT,
          message: err.message,
        }),
      };
    }

    const { verificationId, proposalNonce } = deriveNonSensitiveIdentifiers({
      correlationId: p2.correlation_id,
      protectedIdentifier: pm.protected_identifier.protected_identifier.trim().toLowerCase(),
      sessionNonce: pm.nonce.session_nonce.trim().toLowerCase(),
    });

    return {
      eligible: true,
      context: {
        ...baseCtx,
        verification_id: verificationId,
        commitment_hash: commitmentHash,
        proposal_nonce: proposalNonce,
      },
    };
  }

  /**
   * Step 1 of on-chain multisig flow: Creates a 2-of-3 registration proposal (never bypasses threshold).
   */
  async initiateRegistrationProposal({
    person3Output,
    proposerSigner,
    onStatusChange = null,
    nowMs = Date.now(),
  }) {
    let prepared;
    try {
      prepared = this.prepareFromPerson3Response(person3Output, { nowMs });
    } catch (err) {
      return buildIntegrationResponse({
        blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
        error_code: err.code || ERROR_CODES.PERSON3_INVALID_RESPONSE,
        message: err.message,
      });
    }

    if (!prepared.eligible) {
      return prepared.response;
    }

    const ctx = prepared.context;
    let operationHash;
    let proposalId;

    try {
      // Check on-chain duplicates before proposing
      const [idExists, commExists] = await Promise.all([
        this.registryService.proofExists(ctx.verification_id),
        this.registryService.isCommitmentRegistered(ctx.commitment_hash),
      ]);

      if (idExists || commExists) {
        return buildIntegrationResponse({
          ...ctx,
          blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
          error_code: ERROR_CODES.DUPLICATE_VERIFICATION,
          message: idExists
            ? "Verification proof is already registered on-chain"
            : "Commitment hash is already anchored on-chain",
        });
      }

      operationHash = await this.governanceService.computeOperationHash(
        OPERATION_TYPES.REGISTER_PROOF,
        ctx.verification_id,
        ctx.commitment_hash,
        0
      );
      proposalId = await this.governanceService.computeProposalId(
        operationHash,
        ctx.proposal_nonce
      );

      // Idempotent retry check: inspect existing proposal if already created
      let existing = null;
      try {
        existing = await this.governanceService.getProposal(proposalId);
      } catch {
        existing = null;
      }

      if (existing) {
        if (existing.state === "PENDING" || existing.state === "READY_FOR_EXECUTION") {
          return buildIntegrationResponse({
            ...ctx,
            blockchain_status:
              existing.state === "READY_FOR_EXECUTION"
                ? INTEGRATION_STATUSES.READY_FOR_EXECUTION
                : existing.approvalCount > 0
                  ? INTEGRATION_STATUSES.AWAITING_APPROVALS
                  : INTEGRATION_STATUSES.PROPOSAL_PENDING,
            proposal_id: proposalId,
            operation_hash: operationHash,
            approval_count: existing.approvalCount,
            message: `Existing active proposal reused (${existing.state})`,
          });
        }
        return buildIntegrationResponse({
          ...ctx,
          blockchain_status: INTEGRATION_STATUSES.FAILED,
          proposal_id: proposalId,
          operation_hash: operationHash,
          approval_count: existing.approvalCount,
          error_code:
            existing.state === "EXPIRED"
              ? ERROR_CODES.PROPOSAL_EXPIRED
              : ERROR_CODES.DUPLICATE_VERIFICATION,
          message: `Proposal already exists in terminal state: ${existing.state}`,
        });
      }
    } catch (err) {
      return buildIntegrationResponse({
        ...ctx,
        blockchain_status: INTEGRATION_STATUSES.FAILED,
        error_code: err.code || ERROR_CODES.RPC_ERROR,
        message: err.message,
      });
    }

    const propTx = await this.governanceService.proposeProofRegistration(
      proposerSigner,
      ctx.verification_id,
      ctx.commitment_hash,
      ctx.proposal_nonce,
      {
        onSubmitted: (info) =>
          onStatusChange?.({
            blockchain_status: INTEGRATION_STATUSES.TRANSACTION_SUBMITTED,
            transaction_hash: info.txHash,
            proposal_id: proposalId,
          }),
      }
    );

    if (!propTx.confirmed) {
      return buildIntegrationResponse({
        ...ctx,
        blockchain_status: INTEGRATION_STATUSES.FAILED,
        proposal_id: proposalId,
        operation_hash: operationHash,
        transaction_hash: propTx.txHash,
        block_number: propTx.blockNumber,
        transaction_confirmed: false,
        error_code: propTx.error?.code || ERROR_CODES.TX_REVERTED,
        message: propTx.error?.message || "Failed to create registration proposal",
      });
    }

    return buildIntegrationResponse({
      ...ctx,
      blockchain_status: INTEGRATION_STATUSES.PROPOSAL_PENDING,
      proposal_id: proposalId,
      operation_hash: operationHash,
      approval_count: 0,
      transaction_hash: propTx.txHash,
      block_number: propTx.blockNumber,
      transaction_confirmed: false,
      message: "Registration proposal created on-chain; awaiting 2-of-3 approver confirmations",
    });
  }

  /**
   * Step 2 of on-chain multisig flow: Submits one authorized approver signature/transaction.
   */
  async submitApproval({
    proposalId,
    operationHash,
    approverSigner,
    context = {},
  }) {
    const txRes = await this.governanceService.approveProposal(
      approverSigner,
      proposalId,
      operationHash
    );

    if (!txRes.confirmed) {
      const errMsg = txRes.error?.message || "Approval failed";
      const isExpired = errMsg.includes("ProposalHasExpired");
      return buildIntegrationResponse({
        ...context,
        blockchain_status: INTEGRATION_STATUSES.FAILED,
        proposal_id: proposalId,
        operation_hash: operationHash,
        transaction_hash: txRes.txHash,
        block_number: txRes.blockNumber,
        transaction_confirmed: false,
        error_code: isExpired ? ERROR_CODES.PROPOSAL_EXPIRED : ERROR_CODES.APPROVAL_REJECTED,
        message: errMsg,
      });
    }

    const updated = await this.governanceService.getProposal(proposalId);
    const ready = updated.state === "READY_FOR_EXECUTION";
    return buildIntegrationResponse({
      ...context,
      blockchain_status: ready
        ? INTEGRATION_STATUSES.READY_FOR_EXECUTION
        : INTEGRATION_STATUSES.AWAITING_APPROVALS,
      proposal_id: proposalId,
      operation_hash: operationHash,
      approval_count: updated.approvalCount,
      transaction_hash: txRes.txHash,
      block_number: txRes.blockNumber,
      transaction_confirmed: false,
      message: ready
        ? "Threshold reached (2/3); proposal ready for execution"
        : `Approval ${updated.approvalCount}/${REQUIRED_APPROVALS} recorded; awaiting additional distinct approval`,
    });
  }

  /**
   * Step 3 of on-chain multisig flow: Executes only when 2-of-3 approvals exist, waits for
   * receipt confirmation, and verifies the anchored commitment on-chain.
   */
  async executeApprovedRegistration({
    proposalId,
    operationHash,
    verificationId,
    commitmentHash,
    executorSigner,
    context = {},
    onStatusChange = null,
  }) {
    const baseCtx = {
      ...context,
      verification_id: verificationId,
      commitment_hash: commitmentHash,
      proposal_id: proposalId,
      operation_hash: operationHash,
    };

    // Guard against blind retries when a previous execution tx has unknown status
    const previousTxHash = this._submittedExecutionTxs.get(proposalId);
    if (previousTxHash) {
      const statusCheck = await this.transactionManager.getTransactionStatus(previousTxHash);
      if (statusCheck.state === "SUBMITTED" || statusCheck.state === "PENDING") {
        return buildIntegrationResponse({
          ...baseCtx,
          blockchain_status: INTEGRATION_STATUSES.TRANSACTION_SUBMITTED,
          transaction_hash: previousTxHash,
          transaction_confirmed: false,
          message: "Previous execution transaction is still pending confirmation",
        });
      }
      if (statusCheck.confirmed) {
        this._submittedExecutionTxs.delete(proposalId);
      }
    }

    let proposal;
    try {
      proposal = await this.governanceService.getProposal(proposalId);
    } catch (err) {
      return buildIntegrationResponse({
        ...baseCtx,
        blockchain_status: INTEGRATION_STATUSES.FAILED,
        error_code: err.code || ERROR_CODES.RPC_ERROR,
        message: err.message,
      });
    }

    if (proposal.state === "EXPIRED") {
      return buildIntegrationResponse({
        ...baseCtx,
        approval_count: proposal.approvalCount,
        blockchain_status: INTEGRATION_STATUSES.FAILED,
        error_code: ERROR_CODES.PROPOSAL_EXPIRED,
        message: "Cannot execute expired proposal",
      });
    }
    if (proposal.state === "CANCELLED") {
      return buildIntegrationResponse({
        ...baseCtx,
        approval_count: proposal.approvalCount,
        blockchain_status: INTEGRATION_STATUSES.FAILED,
        error_code: ERROR_CODES.TX_REVERTED,
        message: "Cannot execute cancelled proposal",
      });
    }
    if (proposal.state === "EXECUTED") {
      return buildIntegrationResponse({
        ...baseCtx,
        approval_count: proposal.approvalCount,
        blockchain_status: INTEGRATION_STATUSES.FAILED,
        error_code: ERROR_CODES.DUPLICATE_VERIFICATION,
        message: "Proposal was already executed",
      });
    }

    const execRes = await this.governanceService.executeProposal(
      executorSigner,
      proposalId,
      operationHash,
      {
        onSubmitted: (info) => {
          this._submittedExecutionTxs.set(proposalId, info.txHash);
          onStatusChange?.({
            blockchain_status: INTEGRATION_STATUSES.TRANSACTION_SUBMITTED,
            transaction_hash: info.txHash,
            transaction_confirmed: false,
            proposal_id: proposalId,
          });
        },
      }
    );

    if (!execRes.confirmed) {
      return buildIntegrationResponse({
        ...baseCtx,
        approval_count: proposal.approvalCount,
        blockchain_status: INTEGRATION_STATUSES.FAILED,
        transaction_hash: execRes.txHash,
        block_number: execRes.blockNumber,
        transaction_confirmed: false,
        error_code: execRes.error?.code || ERROR_CODES.TX_REVERTED,
        message: execRes.error?.message || "Execution transaction failed",
      });
    }

    this._submittedExecutionTxs.delete(proposalId);

    // Confirm anchored commitment state on VerificationProofRegistry
    const check = await this.registryService.checkCommitment(verificationId, commitmentHash);
    if (!check.isValid) {
      return buildIntegrationResponse({
        ...baseCtx,
        approval_count: proposal.approvalCount,
        blockchain_status: INTEGRATION_STATUSES.FAILED,
        transaction_hash: execRes.txHash,
        block_number: execRes.blockNumber,
        transaction_confirmed: false,
        error_code: ERROR_CODES.TX_REVERTED,
        message: "Execution receipt mined but on-chain commitment check returned invalid",
      });
    }

    return buildIntegrationResponse({
      ...baseCtx,
      approval_count: proposal.approvalCount,
      blockchain_status: INTEGRATION_STATUSES.CONFIRMED,
      transaction_hash: execRes.txHash,
      block_number: execRes.blockNumber,
      transaction_confirmed: true,
      error_code: null,
      message: "Verification proof anchored and confirmed on-chain via 2-of-3 governance",
    });
  }

  /**
   * End-to-end manual workflow: Person 3 HTTP API -> Proposal -> 2 distinct explicit approvers -> Execution -> Confirmation.
   */
  async runManualVerificationWorkflow({
    registrationNumber,
    proposerSigner,
    approver1Signer,
    approver2Signer,
    executorSigner = approver2Signer,
    onStatusChange = null,
  }) {
    if (!this.person3Adapter) {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_CONFIG,
        "Person3Adapter is required for runManualVerificationWorkflow"
      );
    }

    let person3Output;
    try {
      person3Output = await this.person3Adapter.verifyManual(registrationNumber);
    } catch (err) {
      return buildIntegrationResponse({
        blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
        error_code: err.code || ERROR_CODES.PERSON3_UNAVAILABLE,
        message: err.message,
      });
    }

    return this.runWorkflowFromPerson3Output({
      person3Output,
      proposerSigner,
      approver1Signer,
      approver2Signer,
      executorSigner,
      onStatusChange,
    });
  }

  /**
   * End-to-end OCR workflow: Person 3 HTTP API -> Proposal -> 2 distinct explicit approvers -> Execution -> Confirmation.
   */
  async runOcrVerificationWorkflow({
    registrationNumber,
    confidenceScore = null,
    imageId = null,
    proposerSigner,
    approver1Signer,
    approver2Signer,
    executorSigner = approver2Signer,
    onStatusChange = null,
  }) {
    if (!this.person3Adapter) {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_CONFIG,
        "Person3Adapter is required for runOcrVerificationWorkflow"
      );
    }

    let person3Output;
    try {
      person3Output = await this.person3Adapter.verifyOcr({
        registration_number: registrationNumber,
        confidence_score: confidenceScore,
        image_id: imageId,
      });
    } catch (err) {
      return buildIntegrationResponse({
        blockchain_status: INTEGRATION_STATUSES.NOT_SUBMITTED,
        error_code: err.code || ERROR_CODES.PERSON3_UNAVAILABLE,
        message: err.message,
      });
    }

    return this.runWorkflowFromPerson3Output({
      person3Output,
      proposerSigner,
      approver1Signer,
      approver2Signer,
      executorSigner,
      onStatusChange,
    });
  }

  async runWorkflowFromPerson3Output({
    person3Output,
    proposerSigner,
    approver1Signer,
    approver2Signer,
    executorSigner = approver2Signer,
    onStatusChange = null,
  }) {
    if (!approver1Signer || !approver2Signer) {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_INPUT,
        "Two explicit distinct approver signers are required"
      );
    }
    const [addr1, addr2] = await Promise.all([
      approver1Signer.getAddress(),
      approver2Signer.getAddress(),
    ]);
    if (addr1 === addr2) {
      throw new BlockchainServiceError(
        ERROR_CODES.APPROVAL_REJECTED,
        "Two distinct approver signers are required for 2-of-3 approval"
      );
    }

    const propRes = await this.initiateRegistrationProposal({
      person3Output,
      proposerSigner,
      onStatusChange,
    });
    if (
      propRes.blockchain_status !== INTEGRATION_STATUSES.PROPOSAL_PENDING &&
      propRes.blockchain_status !== INTEGRATION_STATUSES.AWAITING_APPROVALS &&
      propRes.blockchain_status !== INTEGRATION_STATUSES.READY_FOR_EXECUTION
    ) {
      return propRes;
    }

    const baseCtx = {
      verification_id: propRes.verification_id,
      correlation_id: propRes.correlation_id,
      masked_plate: propRes.masked_plate,
      upstream_classification: propRes.upstream_classification,
      upstream_verification_status: propRes.upstream_verification_status,
      commitment_hash: propRes.commitment_hash,
    };

    if (propRes.approval_count < 1) {
      const app1 = await this.submitApproval({
        proposalId: propRes.proposal_id,
        operationHash: propRes.operation_hash,
        approverSigner: approver1Signer,
        context: baseCtx,
      });
      if (app1.blockchain_status === INTEGRATION_STATUSES.FAILED) {
        return app1;
      }
      onStatusChange?.(app1);
    }

    const app2 = await this.submitApproval({
      proposalId: propRes.proposal_id,
      operationHash: propRes.operation_hash,
      approverSigner: approver2Signer,
      context: baseCtx,
    });
    if (app2.blockchain_status === INTEGRATION_STATUSES.FAILED) {
      return app2;
    }
    onStatusChange?.(app2);

    return this.executeApprovedRegistration({
      proposalId: propRes.proposal_id,
      operationHash: propRes.operation_hash,
      verificationId: propRes.verification_id,
      commitmentHash: propRes.commitment_hash,
      executorSigner,
      context: baseCtx,
      onStatusChange,
    });
  }
}

module.exports = {
  IntegrationWorkflowService,
  deriveNonSensitiveIdentifiers,
  buildIntegrationResponse,
  ELIGIBLE_CLASSIFICATION,
  ELIGIBLE_STATUS,
};
