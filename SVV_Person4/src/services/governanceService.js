const { ethers } = require("ethers");
const {
  OPERATION_TYPES,
  OPERATION_TYPE_LABELS,
  PROPOSAL_STATES,
} = require("../types/blockchain");
const {
  assertValidAddress,
  assertValidBytes32,
  assertValidProposalId,
  assertValidReasonCode,
} = require("../utils/validation");
const { getReadOnlyContract, getSignedContract } = require("./providerService");
const { TransactionManager } = require("./transactionManager");

class GovernanceService {
  /**
   * @param {object} options
   * @param {import("ethers").Provider} options.provider
   * @param {string} options.governanceAddress
   * @param {Array} options.abi
   * @param {number} options.expectedChainId
   * @param {number} [options.confirmations=1]
   * @param {number} [options.timeoutMs=60000]
   * @param {TransactionManager} [options.transactionManager]
   * @param {import("ethers").Interface[]} [options.extraInterfaces=[]]
   */
  constructor({
    provider,
    governanceAddress,
    abi,
    expectedChainId,
    confirmations = 1,
    timeoutMs = 60000,
    transactionManager = null,
    extraInterfaces = [],
  }) {
    this.provider = provider;
    this.governanceAddress = assertValidAddress(governanceAddress, "governanceAddress");
    this.abi = abi;
    this.expectedChainId = Number(expectedChainId);
    this.readContract = getReadOnlyContract(this.governanceAddress, this.abi, this.provider);
    this.txManager =
      transactionManager ||
      new TransactionManager({
        provider: this.provider,
        expectedChainId: this.expectedChainId,
        confirmations,
        timeoutMs,
        interfaces: [this.readContract.interface, ...extraInterfaces],
      });
  }

  // -------------------------
  // Read-only operations
  // -------------------------

  async getApprovers() {
    const approvers = await this.readContract.getApprovers();
    return Array.from(approvers);
  }

  async isApprover(address) {
    const validAddr = assertValidAddress(address, "approverAddress");
    return Boolean(await this.readContract.isApprover(validAddr));
  }

  async getApprovalThreshold() {
    return Number(await this.readContract.APPROVAL_THRESHOLD());
  }

  async getExpiryDuration() {
    return Number(await this.readContract.proposalExpiryDuration());
  }

  async computeOperationHash(operationType, verificationId, commitmentHash, reasonCode) {
    const validId = assertValidBytes32(verificationId, "verificationId");
    const validCommitment = assertValidBytes32(commitmentHash, "commitmentHash", {
      allowZero: operationType === OPERATION_TYPES.REVOKE_PROOF,
    });
    const validReason = assertValidReasonCode(reasonCode);
    return this.readContract.computeOperationHash(
      operationType,
      validId,
      validCommitment,
      validReason
    );
  }

  async computeProposalId(operationHash, nonce) {
    const validOpHash = assertValidBytes32(operationHash, "operationHash");
    const validNonce = assertValidBytes32(nonce, "nonce");
    return this.readContract.computeProposalId(validOpHash, validNonce);
  }

  async getProposalState(proposalId) {
    const validProposalId = assertValidProposalId(proposalId);
    const code = Number(await this.readContract.getProposalState(validProposalId));
    return {
      code,
      label: PROPOSAL_STATES[code] || "UNKNOWN",
    };
  }

  async getProposal(proposalId) {
    const validProposalId = assertValidProposalId(proposalId);
    const [p, state] = await Promise.all([
      this.readContract.getProposal(validProposalId),
      this.getProposalState(validProposalId),
    ]);
    const opType = Number(p.operationType);
    return {
      proposalId: p.proposalId,
      operationHash: p.operationHash,
      operationType: opType,
      operationTypeLabel: OPERATION_TYPE_LABELS[opType] || "UNKNOWN",
      verificationId: p.verificationId,
      commitmentHash: p.commitmentHash,
      reasonCode: Number(p.reasonCode),
      proposer: p.proposer,
      createdAt: Number(p.createdAt),
      expiresAt: Number(p.expiresAt),
      approvalCount: Number(p.approvalCount),
      executed: Boolean(p.executed),
      cancelled: Boolean(p.cancelled),
      expired: Boolean(p.expired),
      executedAt: Number(p.executedAt),
      executedBy: p.executedBy,
      cancelledAt: Number(p.cancelledAt),
      cancelledBy: p.cancelledBy,
      state: state.label,
      stateCode: state.code,
    };
  }

  async getApprovalCount(proposalId) {
    const proposal = await this.getProposal(proposalId);
    return proposal.approvalCount;
  }

  async hasApproverApproved(proposalId, approverAddress) {
    const validProposalId = assertValidProposalId(proposalId);
    const validApprover = assertValidAddress(approverAddress, "approverAddress");
    return Boolean(await this.readContract.hasApproved(validProposalId, validApprover));
  }

  async isProposalReady(proposalId) {
    const state = await this.getProposalState(proposalId);
    return state.label === "READY_FOR_EXECUTION";
  }

  // -------------------------
  // Signer-based operations
  // -------------------------

  async proposeProofRegistration(proposerSigner, verificationId, commitmentHash, nonce, options = {}) {
    const validId = assertValidBytes32(verificationId, "verificationId");
    const validCommitment = assertValidBytes32(commitmentHash, "commitmentHash");
    const validNonce = assertValidBytes32(nonce, "nonce");
    const signedContract = getSignedContract(this.governanceAddress, this.abi, proposerSigner);

    const operationHash = await this.computeOperationHash(
      OPERATION_TYPES.REGISTER_PROOF,
      validId,
      validCommitment,
      0
    );
    const proposalId = await this.computeProposalId(operationHash, validNonce);

    const txResult = await this.txManager.submitAndConfirm({
      sendTx: () => signedContract.proposeProofRegistration(validId, validCommitment, validNonce),
      confirmations: options.confirmations,
      timeoutMs: options.timeoutMs,
      idempotencyKey: options.idempotencyKey || `propose-reg:${proposalId}`,
      onSubmitted: options.onSubmitted,
      throwOnFailure: options.throwOnFailure,
    });

    return {
      ...txResult,
      proposalId,
      operationHash,
      operationType: OPERATION_TYPE_LABELS[OPERATION_TYPES.REGISTER_PROOF],
    };
  }

  async proposeProofRevocation(proposerSigner, verificationId, reasonCode, nonce, options = {}) {
    const validId = assertValidBytes32(verificationId, "verificationId");
    const validReason = assertValidReasonCode(reasonCode);
    const validNonce = assertValidBytes32(nonce, "nonce");
    const signedContract = getSignedContract(this.governanceAddress, this.abi, proposerSigner);

    const operationHash = await this.computeOperationHash(
      OPERATION_TYPES.REVOKE_PROOF,
      validId,
      ethers.ZeroHash,
      validReason
    );
    const proposalId = await this.computeProposalId(operationHash, validNonce);

    const txResult = await this.txManager.submitAndConfirm({
      sendTx: () => signedContract.proposeProofRevocation(validId, validReason, validNonce),
      confirmations: options.confirmations,
      timeoutMs: options.timeoutMs,
      idempotencyKey: options.idempotencyKey || `propose-rev:${proposalId}`,
      onSubmitted: options.onSubmitted,
      throwOnFailure: options.throwOnFailure,
    });

    return {
      ...txResult,
      proposalId,
      operationHash,
      operationType: OPERATION_TYPE_LABELS[OPERATION_TYPES.REVOKE_PROOF],
    };
  }

  async approveProposal(approverSigner, proposalId, expectedOperationHash, options = {}) {
    const validProposalId = assertValidProposalId(proposalId);
    const validOpHash = assertValidBytes32(expectedOperationHash, "expectedOperationHash");
    const signedContract = getSignedContract(this.governanceAddress, this.abi, approverSigner);

    const txResult = await this.txManager.submitAndConfirm({
      sendTx: () => signedContract.approveProposal(validProposalId, validOpHash),
      confirmations: options.confirmations,
      timeoutMs: options.timeoutMs,
      idempotencyKey: options.idempotencyKey || null,
      onSubmitted: options.onSubmitted,
      throwOnFailure: options.throwOnFailure,
    });

    return {
      ...txResult,
      proposalId: validProposalId,
      operationHash: validOpHash,
    };
  }

  async executeProposal(executorSigner, proposalId, expectedOperationHash, options = {}) {
    const validProposalId = assertValidProposalId(proposalId);
    const validOpHash = assertValidBytes32(expectedOperationHash, "expectedOperationHash");
    const signedContract = getSignedContract(this.governanceAddress, this.abi, executorSigner);

    const txResult = await this.txManager.submitAndConfirm({
      sendTx: () => signedContract.executeProposal(validProposalId, validOpHash),
      confirmations: options.confirmations,
      timeoutMs: options.timeoutMs,
      idempotencyKey: options.idempotencyKey || `exec:${validProposalId}`,
      onSubmitted: options.onSubmitted,
      throwOnFailure: options.throwOnFailure,
    });

    return {
      ...txResult,
      proposalId: validProposalId,
      operationHash: validOpHash,
    };
  }

  async cancelProposal(signer, proposalId, options = {}) {
    const validProposalId = assertValidProposalId(proposalId);
    const signedContract = getSignedContract(this.governanceAddress, this.abi, signer);

    const txResult = await this.txManager.submitAndConfirm({
      sendTx: () => signedContract.cancelProposal(validProposalId),
      confirmations: options.confirmations,
      timeoutMs: options.timeoutMs,
      idempotencyKey: options.idempotencyKey || `cancel:${validProposalId}`,
      onSubmitted: options.onSubmitted,
      throwOnFailure: options.throwOnFailure,
    });

    return {
      ...txResult,
      proposalId: validProposalId,
    };
  }

  async markExpired(signer, proposalId, options = {}) {
    const validProposalId = assertValidProposalId(proposalId);
    const signedContract = getSignedContract(this.governanceAddress, this.abi, signer);

    const txResult = await this.txManager.submitAndConfirm({
      sendTx: () => signedContract.markExpired(validProposalId),
      confirmations: options.confirmations,
      timeoutMs: options.timeoutMs,
      idempotencyKey: options.idempotencyKey || `expire:${validProposalId}`,
      onSubmitted: options.onSubmitted,
      throwOnFailure: options.throwOnFailure,
    });

    return {
      ...txResult,
      proposalId: validProposalId,
    };
  }
}

module.exports = {
  GovernanceService,
};
