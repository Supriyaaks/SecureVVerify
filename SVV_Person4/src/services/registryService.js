const { ethers } = require("ethers");
const { ERROR_CODES, BlockchainServiceError } = require("../types/blockchain");
const {
  assertValidAddress,
  assertValidBytes32,
} = require("../utils/validation");
const { getReadOnlyContract, getSignedContract } = require("./providerService");
const { TransactionManager } = require("./transactionManager");

class RegistryService {
  /**
   * @param {object} options
   * @param {import("ethers").Provider} options.provider
   * @param {string} options.registryAddress
   * @param {Array} options.abi
   * @param {number} options.expectedChainId
   * @param {number} [options.confirmations=1]
   * @param {number} [options.timeoutMs=60000]
   * @param {TransactionManager} [options.transactionManager]
   */
  constructor({
    provider,
    registryAddress,
    abi,
    expectedChainId,
    confirmations = 1,
    timeoutMs = 60000,
    transactionManager = null,
  }) {
    this.provider = provider;
    this.registryAddress = assertValidAddress(registryAddress, "registryAddress");
    this.abi = abi;
    this.expectedChainId = Number(expectedChainId);
    this.readContract = getReadOnlyContract(this.registryAddress, this.abi, this.provider);
    this.txManager =
      transactionManager ||
      new TransactionManager({
        provider: this.provider,
        expectedChainId: this.expectedChainId,
        confirmations,
        timeoutMs,
        interfaces: [this.readContract.interface],
      });
  }

  // -------------------------
  // Read-only operations
  // -------------------------

  async proofExists(verificationId) {
    const validId = assertValidBytes32(verificationId, "verificationId", { allowZero: true });
    return Boolean(await this.readContract.proofExists(validId));
  }

  async getProof(verificationId) {
    const validId = assertValidBytes32(verificationId, "verificationId");
    const rec = await this.readContract.getProof(validId);
    return {
      verificationId: rec.verificationId,
      commitmentHash: rec.commitmentHash,
      submittedBy: rec.submittedBy,
      registeredAt: Number(rec.registeredAt),
      revoked: Boolean(rec.revoked),
      revokedAt: Number(rec.revokedAt),
      revokedBy: rec.revokedBy,
      revocationReasonCode: Number(rec.revocationReasonCode),
    };
  }

  async checkCommitment(verificationId, commitmentHash) {
    const validId = assertValidBytes32(verificationId, "verificationId");
    const validCommitment = assertValidBytes32(commitmentHash, "commitmentHash");
    const [matches, revoked, isValid] = await this.readContract.checkCommitment(
      validId,
      validCommitment
    );
    return {
      verificationId: validId,
      commitmentHash: validCommitment,
      matches: Boolean(matches),
      revoked: Boolean(revoked),
      isValid: Boolean(isValid),
    };
  }

  async isRevoked(verificationId) {
    const validId = assertValidBytes32(verificationId, "verificationId");
    return Boolean(await this.readContract.isRevoked(validId));
  }

  async isCommitmentRegistered(commitmentHash) {
    const validCommitment = assertValidBytes32(commitmentHash, "commitmentHash", {
      allowZero: true,
    });
    return Boolean(await this.readContract.isCommitmentRegistered(validCommitment));
  }

  async getGovernanceContract() {
    return this.readContract.governanceContract();
  }

  async computeSha256(dataBytes) {
    if (!(dataBytes instanceof Uint8Array) && !(typeof dataBytes === "string" && ethers.isHexString(dataBytes))) {
      throw new BlockchainServiceError(
        ERROR_CODES.INVALID_INPUT,
        "dataBytes must be a Uint8Array or 0x-prefixed hex byte string"
      );
    }
    return this.readContract.computeSha256(dataBytes);
  }

  // -------------------------
  // Signer-based operations
  // -------------------------

  /**
   * Anchors a non-sensitive proof commitment via an authorized VERIFIER_ROLE or RTO_ADMIN_ROLE signer.
   */
  async registerProof(signer, verificationId, commitmentHash, options = {}) {
    const validId = assertValidBytes32(verificationId, "verificationId");
    const validCommitment = assertValidBytes32(commitmentHash, "commitmentHash");
    const signedContract = getSignedContract(this.registryAddress, this.abi, signer);

    const txResult = await this.txManager.submitAndConfirm({
      sendTx: () => signedContract.registerProof(validId, validCommitment),
      confirmations: options.confirmations,
      timeoutMs: options.timeoutMs,
      idempotencyKey: options.idempotencyKey || `register:${validId}`,
      onSubmitted: options.onSubmitted,
      throwOnFailure: options.throwOnFailure,
    });

    return {
      ...txResult,
      verificationId: validId,
      commitmentHash: validCommitment,
    };
  }

  /**
   * Executes an audited on-chain verification transaction (emits ProofVerified).
   */
  async verifyProof(signer, verificationId, commitmentHash, options = {}) {
    const validId = assertValidBytes32(verificationId, "verificationId");
    const validCommitment = assertValidBytes32(commitmentHash, "commitmentHash");
    const signedContract = getSignedContract(this.registryAddress, this.abi, signer);

    const txResult = await this.txManager.submitAndConfirm({
      sendTx: () => signedContract.verifyProof(validId, validCommitment),
      confirmations: options.confirmations,
      timeoutMs: options.timeoutMs,
      idempotencyKey: options.idempotencyKey || null,
      onSubmitted: options.onSubmitted,
      throwOnFailure: options.throwOnFailure,
    });

    let verificationOutcome = null;
    if (txResult.success && txResult.receipt?.logs) {
      for (const log of txResult.receipt.logs) {
        try {
          const parsed = this.readContract.interface.parseLog(log);
          if (parsed && parsed.name === "ProofVerified") {
            verificationOutcome = {
              commitmentMatches: Boolean(parsed.args.commitmentMatches),
              revoked: Boolean(parsed.args.revoked),
              isValid: Boolean(parsed.args.isValid),
              verifiedAt: Number(parsed.args.verifiedAt),
            };
            break;
          }
        } catch {
          // Ignore logs from unrelated interfaces
        }
      }
    }

    return {
      ...txResult,
      verificationId: validId,
      commitmentHash: validCommitment,
      verificationOutcome,
    };
  }
}

module.exports = {
  RegistryService,
};
