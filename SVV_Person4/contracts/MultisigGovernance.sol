// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IVerificationProofRegistry {
    function registerProof(bytes32 verificationId, bytes32 commitmentHash) external;
    function revokeProof(bytes32 verificationId, uint8 reasonCode) external;
}

/**
 * @title MultisigGovernance
 * @notice 2-of-3 multisignature governance contract for SecureVVerify (Person 4).
 *
 * Enforces 2-of-3 threshold approval across exactly three configured distinct
 * approver addresses before sensitive operations (proof registration or revocation)
 * can execute against `VerificationProofRegistry`.
 *
 * Security Guarantees:
 * - Exactly 3 distinct non-zero approvers managed only by DEFAULT_ADMIN_ROLE.
 * - Deterministic domain-separated `operationHash` binds approvers to exact parameters.
 * - Proposers are never automatically counted as an approval.
 * - Prevents duplicate approvals, duplicate proposals, replay of executed operations,
 *   execution with < 2 approvals, and execution/approval of expired or cancelled proposals.
 * - Uses ReentrancyGuard and Checks-Effects-Interactions on execution.
 */
contract MultisigGovernance is AccessControl, ReentrancyGuard {
    bytes32 public constant PROPOSER_ROLE = keccak256("PROPOSER_ROLE");
    bytes32 public constant APPROVER_ROLE = keccak256("APPROVER_ROLE");

    uint256 public constant REQUIRED_APPROVERS_COUNT = 3;
    uint256 public constant APPROVAL_THRESHOLD = 2;
    uint256 public constant MIN_EXPIRY_DURATION = 60;
    uint256 public constant MAX_EXPIRY_DURATION = 30 days;

    enum OperationType {
        REGISTER_PROOF,
        REVOKE_PROOF
    }

    enum ProposalState {
        PENDING,
        READY_FOR_EXECUTION,
        EXECUTED,
        CANCELLED,
        EXPIRED
    }

    struct Proposal {
        bytes32 proposalId;
        bytes32 operationHash;
        OperationType operationType;
        bytes32 verificationId;
        bytes32 commitmentHash;
        uint8 reasonCode;
        address proposer;
        uint256 createdAt;
        uint256 expiresAt;
        uint256 approvalCount;
        bool executed;
        bool cancelled;
        bool expired;
        uint256 executedAt;
        address executedBy;
        uint256 cancelledAt;
        address cancelledBy;
    }

    IVerificationProofRegistry public immutable registry;
    uint256 public proposalExpiryDuration;
    uint256 public totalProposals;

    address[3] private _approvers;
    mapping(address => bool) public isApprover;

    mapping(bytes32 => Proposal) private _proposals;
    mapping(bytes32 => mapping(address => bool)) public hasApproved;
    mapping(bytes32 => bytes32) public activeProposalForOperation;
    mapping(bytes32 => bool) public executedOperations;

    event ApproverConfigured(
        uint8 indexed slotIndex,
        address indexed previousApprover,
        address indexed newApprover,
        address configuredBy
    );

    event ExpiryDurationUpdated(
        uint256 previousDuration,
        uint256 newDuration,
        address indexed updatedBy
    );

    event ProposalCreated(
        bytes32 indexed proposalId,
        bytes32 indexed operationHash,
        OperationType indexed operationType,
        bytes32 verificationId,
        address proposer,
        uint256 createdAt,
        uint256 expiresAt
    );

    event ApprovalReceived(
        bytes32 indexed proposalId,
        address indexed approver,
        uint256 approvalCount,
        uint256 approvedAt
    );

    event ProposalReadyForExecution(
        bytes32 indexed proposalId,
        bytes32 indexed operationHash,
        uint256 approvalCount,
        uint256 readyAt
    );

    event ProposalExecuted(
        bytes32 indexed proposalId,
        bytes32 indexed operationHash,
        OperationType indexed operationType,
        bytes32 verificationId,
        address executor,
        uint256 executedAt
    );

    event ProposalCancelled(
        bytes32 indexed proposalId,
        address indexed cancelledBy,
        uint256 cancelledAt
    );

    event ProposalExpired(
        bytes32 indexed proposalId,
        uint256 expiredAt
    );

    error ZeroAddress();
    error InvalidRegistryAddress(address registryAddress);
    error InvalidApproverIndex(uint8 index);
    error DuplicateApprover(address approver);
    error SameApprover(address approver);
    error ApproverRoleManagedByConfiguration();
    error InvalidExpiryDuration(uint256 duration);
    error InvalidVerificationId();
    error InvalidCommitment();
    error ProposalAlreadyExists(bytes32 proposalId);
    error DuplicateActiveProposal(bytes32 operationHash, bytes32 existingProposalId);
    error OperationAlreadyExecuted(bytes32 operationHash);
    error ProposalNotFound(bytes32 proposalId);
    error ProposalAlreadyExecuted(bytes32 proposalId);
    error ProposalAlreadyCancelled(bytes32 proposalId);
    error ProposalHasExpired(bytes32 proposalId);
    error ProposalNotYetExpired(bytes32 proposalId, uint256 expiresAt);
    error ProposalAlreadyMarkedExpired(bytes32 proposalId);
    error UnauthorizedApprover(address caller);
    error DuplicateApproval(bytes32 proposalId, address approver);
    error InsufficientApprovals(bytes32 proposalId, uint256 currentApprovals, uint256 requiredApprovals);
    error InvalidOperationHash(bytes32 providedHash, bytes32 expectedHash);
    error UnauthorizedCanceller(address caller);
    error UnauthorizedExecutor(address caller);

    /**
     * @notice Deploys 2-of-3 multisignature governance bound to `registryAddress`.
     * @param initialAdmin Non-zero administrator address (gets DEFAULT_ADMIN_ROLE & PROPOSER_ROLE).
     * @param registryAddress Deployed VerificationProofRegistry contract address.
     * @param initialApprovers Exactly three distinct non-zero approver wallet addresses.
     * @param initialExpiryDuration Proposal validity duration in seconds.
     */
    constructor(
        address initialAdmin,
        address registryAddress,
        address[3] memory initialApprovers,
        uint256 initialExpiryDuration
    ) {
        if (initialAdmin == address(0) || registryAddress == address(0)) {
            revert ZeroAddress();
        }
        if (registryAddress.code.length == 0) {
            revert InvalidRegistryAddress(registryAddress);
        }
        if (
            initialExpiryDuration < MIN_EXPIRY_DURATION ||
            initialExpiryDuration > MAX_EXPIRY_DURATION
        ) {
            revert InvalidExpiryDuration(initialExpiryDuration);
        }

        registry = IVerificationProofRegistry(registryAddress);
        proposalExpiryDuration = initialExpiryDuration;

        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(PROPOSER_ROLE, initialAdmin);

        _setInitialApprovers(initialApprovers);
    }

    /**
     * @notice Replaces an approver at `slotIndex` (0, 1, or 2) with a distinct non-zero address.
     */
    function replaceApprover(
        uint8 slotIndex,
        address newApprover
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (slotIndex >= REQUIRED_APPROVERS_COUNT) {
            revert InvalidApproverIndex(slotIndex);
        }
        if (newApprover == address(0)) {
            revert ZeroAddress();
        }
        address previous = _approvers[slotIndex];
        if (previous == newApprover) {
            revert SameApprover(newApprover);
        }
        if (isApprover[newApprover]) {
            revert DuplicateApprover(newApprover);
        }

        isApprover[previous] = false;
        _revokeRole(APPROVER_ROLE, previous);

        _approvers[slotIndex] = newApprover;
        isApprover[newApprover] = true;
        _grantRole(APPROVER_ROLE, newApprover);

        emit ApproverConfigured(slotIndex, previous, newApprover, msg.sender);
    }

    /**
     * @notice Updates the default expiry duration for newly created proposals.
     */
    function setProposalExpiryDuration(
        uint256 newDuration
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newDuration < MIN_EXPIRY_DURATION || newDuration > MAX_EXPIRY_DURATION) {
            revert InvalidExpiryDuration(newDuration);
        }
        uint256 previous = proposalExpiryDuration;
        proposalExpiryDuration = newDuration;
        emit ExpiryDurationUpdated(previous, newDuration, msg.sender);
    }

    /**
     * @notice Computes the deterministic domain-separated operation hash for given parameters.
     */
    function computeOperationHash(
        OperationType operationType,
        bytes32 verificationId,
        bytes32 commitmentHash,
        uint8 reasonCode
    ) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                address(this),
                block.chainid,
                address(registry),
                operationType,
                verificationId,
                commitmentHash,
                reasonCode
            )
        );
    }

    /**
     * @notice Computes the deterministic proposal ID from an operation hash and caller nonce.
     */
    function computeProposalId(
        bytes32 operationHash,
        bytes32 nonce
    ) public pure returns (bytes32) {
        return keccak256(abi.encode(operationHash, nonce));
    }

    /**
     * @notice Creates a 2-of-3 proposal to register a verification proof on the registry.
     * @dev Proposer is NOT counted as an approval; approvalCount starts at 0.
     */
    function proposeProofRegistration(
        bytes32 verificationId,
        bytes32 commitmentHash,
        bytes32 nonce
    ) external onlyRole(PROPOSER_ROLE) returns (bytes32 proposalId, bytes32 operationHash) {
        if (verificationId == bytes32(0)) {
            revert InvalidVerificationId();
        }
        if (commitmentHash == bytes32(0)) {
            revert InvalidCommitment();
        }
        return _createProposal(
            OperationType.REGISTER_PROOF,
            verificationId,
            commitmentHash,
            0,
            nonce
        );
    }

    /**
     * @notice Creates a 2-of-3 proposal to revoke an existing verification proof.
     * @dev Proposer is NOT counted as an approval; approvalCount starts at 0.
     */
    function proposeProofRevocation(
        bytes32 verificationId,
        uint8 reasonCode,
        bytes32 nonce
    ) external onlyRole(PROPOSER_ROLE) returns (bytes32 proposalId, bytes32 operationHash) {
        if (verificationId == bytes32(0)) {
            revert InvalidVerificationId();
        }
        return _createProposal(
            OperationType.REVOKE_PROOF,
            verificationId,
            bytes32(0),
            reasonCode,
            nonce
        );
    }

    /**
     * @notice Submits an approval from one of the three authorized approvers.
     * @param proposalId Target proposal ID.
     * @param expectedOperationHash Deterministic operation hash confirmed by the approver.
     */
    function approveProposal(
        bytes32 proposalId,
        bytes32 expectedOperationHash
    ) external {
        if (!isApprover[msg.sender]) {
            revert UnauthorizedApprover(msg.sender);
        }

        Proposal storage proposal = _proposals[proposalId];
        if (proposal.createdAt == 0) {
            revert ProposalNotFound(proposalId);
        }
        if (proposal.executed) {
            revert ProposalAlreadyExecuted(proposalId);
        }
        if (proposal.cancelled) {
            revert ProposalAlreadyCancelled(proposalId);
        }
        if (proposal.expired || block.timestamp >= proposal.expiresAt) {
            revert ProposalHasExpired(proposalId);
        }

        bytes32 recomputedHash = computeOperationHash(
            proposal.operationType,
            proposal.verificationId,
            proposal.commitmentHash,
            proposal.reasonCode
        );
        if (recomputedHash != proposal.operationHash || expectedOperationHash != proposal.operationHash) {
            revert InvalidOperationHash(expectedOperationHash, proposal.operationHash);
        }

        if (hasApproved[proposalId][msg.sender]) {
            revert DuplicateApproval(proposalId, msg.sender);
        }

        hasApproved[proposalId][msg.sender] = true;
        proposal.approvalCount += 1;

        emit ApprovalReceived(proposalId, msg.sender, proposal.approvalCount, block.timestamp);

        if (proposal.approvalCount == APPROVAL_THRESHOLD) {
            emit ProposalReadyForExecution(
                proposalId,
                proposal.operationHash,
                proposal.approvalCount,
                block.timestamp
            );
        }
    }

    /**
     * @notice Executes an approved proposal once >= 2 distinct authorized approvals exist.
     * @param proposalId Target proposal ID.
     * @param expectedOperationHash Deterministic operation hash expected by executor.
     */
    function executeProposal(
        bytes32 proposalId,
        bytes32 expectedOperationHash
    ) external nonReentrant {
        bool authorizedExecutor = isApprover[msg.sender] ||
            hasRole(PROPOSER_ROLE, msg.sender) ||
            hasRole(DEFAULT_ADMIN_ROLE, msg.sender);
        if (!authorizedExecutor) {
            revert UnauthorizedExecutor(msg.sender);
        }

        Proposal storage proposal = _proposals[proposalId];
        if (proposal.createdAt == 0) {
            revert ProposalNotFound(proposalId);
        }
        if (proposal.executed) {
            revert ProposalAlreadyExecuted(proposalId);
        }
        if (proposal.cancelled) {
            revert ProposalAlreadyCancelled(proposalId);
        }
        if (proposal.expired || block.timestamp >= proposal.expiresAt) {
            revert ProposalHasExpired(proposalId);
        }
        if (proposal.approvalCount < APPROVAL_THRESHOLD) {
            revert InsufficientApprovals(proposalId, proposal.approvalCount, APPROVAL_THRESHOLD);
        }

        bytes32 recomputedHash = computeOperationHash(
            proposal.operationType,
            proposal.verificationId,
            proposal.commitmentHash,
            proposal.reasonCode
        );
        if (recomputedHash != proposal.operationHash || expectedOperationHash != proposal.operationHash) {
            revert InvalidOperationHash(expectedOperationHash, proposal.operationHash);
        }
        if (executedOperations[proposal.operationHash]) {
            revert OperationAlreadyExecuted(proposal.operationHash);
        }

        // Effects before external interaction (atomically reverted if registry call fails)
        proposal.executed = true;
        proposal.executedAt = block.timestamp;
        proposal.executedBy = msg.sender;
        executedOperations[proposal.operationHash] = true;
        if (activeProposalForOperation[proposal.operationHash] == proposalId) {
            activeProposalForOperation[proposal.operationHash] = bytes32(0);
        }

        if (proposal.operationType == OperationType.REGISTER_PROOF) {
            registry.registerProof(proposal.verificationId, proposal.commitmentHash);
        } else {
            registry.revokeProof(proposal.verificationId, proposal.reasonCode);
        }

        emit ProposalExecuted(
            proposalId,
            proposal.operationHash,
            proposal.operationType,
            proposal.verificationId,
            msg.sender,
            block.timestamp
        );
    }

    /**
     * @notice Cancels a pending or ready proposal while preserving historical records.
     */
    function cancelProposal(bytes32 proposalId) external {
        Proposal storage proposal = _proposals[proposalId];
        if (proposal.createdAt == 0) {
            revert ProposalNotFound(proposalId);
        }

        bool canCancel = hasRole(DEFAULT_ADMIN_ROLE, msg.sender) ||
            (msg.sender == proposal.proposer && hasRole(PROPOSER_ROLE, msg.sender));
        if (!canCancel) {
            revert UnauthorizedCanceller(msg.sender);
        }

        if (proposal.executed) {
            revert ProposalAlreadyExecuted(proposalId);
        }
        if (proposal.cancelled) {
            revert ProposalAlreadyCancelled(proposalId);
        }
        if (proposal.expired || block.timestamp >= proposal.expiresAt) {
            revert ProposalHasExpired(proposalId);
        }

        proposal.cancelled = true;
        proposal.cancelledAt = block.timestamp;
        proposal.cancelledBy = msg.sender;
        if (activeProposalForOperation[proposal.operationHash] == proposalId) {
            activeProposalForOperation[proposal.operationHash] = bytes32(0);
        }

        emit ProposalCancelled(proposalId, msg.sender, block.timestamp);
    }

    /**
     * @notice Marks an elapsed proposal as expired on-chain and emits `ProposalExpired`.
     */
    function markExpired(bytes32 proposalId) external {
        Proposal storage proposal = _proposals[proposalId];
        if (proposal.createdAt == 0) {
            revert ProposalNotFound(proposalId);
        }
        if (proposal.executed) {
            revert ProposalAlreadyExecuted(proposalId);
        }
        if (proposal.cancelled) {
            revert ProposalAlreadyCancelled(proposalId);
        }
        if (proposal.expired) {
            revert ProposalAlreadyMarkedExpired(proposalId);
        }
        if (block.timestamp < proposal.expiresAt) {
            revert ProposalNotYetExpired(proposalId, proposal.expiresAt);
        }

        proposal.expired = true;
        if (activeProposalForOperation[proposal.operationHash] == proposalId) {
            activeProposalForOperation[proposal.operationHash] = bytes32(0);
        }

        emit ProposalExpired(proposalId, block.timestamp);
    }

    function getApprovers() external view returns (address[3] memory) {
        return _approvers;
    }

    function getProposal(bytes32 proposalId) external view returns (Proposal memory proposal) {
        proposal = _proposals[proposalId];
        if (proposal.createdAt == 0) {
            revert ProposalNotFound(proposalId);
        }
    }

    function getProposalState(bytes32 proposalId) public view returns (ProposalState) {
        Proposal storage proposal = _proposals[proposalId];
        if (proposal.createdAt == 0) {
            revert ProposalNotFound(proposalId);
        }
        if (proposal.executed) {
            return ProposalState.EXECUTED;
        }
        if (proposal.cancelled) {
            return ProposalState.CANCELLED;
        }
        if (proposal.expired || block.timestamp >= proposal.expiresAt) {
            return ProposalState.EXPIRED;
        }
        if (proposal.approvalCount >= APPROVAL_THRESHOLD) {
            return ProposalState.READY_FOR_EXECUTION;
        }
        return ProposalState.PENDING;
    }

    /// @dev Prevent bypassing the 3-approver invariant via direct AccessControl role calls.
    function grantRole(bytes32 role, address account) public override onlyRole(getRoleAdmin(role)) {
        if (role == APPROVER_ROLE) {
            revert ApproverRoleManagedByConfiguration();
        }
        super.grantRole(role, account);
    }

    /// @dev Prevent bypassing the 3-approver invariant via direct AccessControl role calls.
    function revokeRole(bytes32 role, address account) public override onlyRole(getRoleAdmin(role)) {
        if (role == APPROVER_ROLE) {
            revert ApproverRoleManagedByConfiguration();
        }
        super.revokeRole(role, account);
    }

    /// @dev Prevent an approver from renouncing their slot unilaterally without replacement.
    function renounceRole(bytes32 role, address callerConfirmation) public override {
        if (role == APPROVER_ROLE) {
            revert ApproverRoleManagedByConfiguration();
        }
        super.renounceRole(role, callerConfirmation);
    }

    function _setInitialApprovers(address[3] memory initialApprovers) internal {
        for (uint8 i = 0; i < REQUIRED_APPROVERS_COUNT; i++) {
            address approver = initialApprovers[i];
            if (approver == address(0)) {
                revert ZeroAddress();
            }
            if (isApprover[approver]) {
                revert DuplicateApprover(approver);
            }
            _approvers[i] = approver;
            isApprover[approver] = true;
            _grantRole(APPROVER_ROLE, approver);
            emit ApproverConfigured(i, address(0), approver, msg.sender);
        }
    }

    function _createProposal(
        OperationType operationType,
        bytes32 verificationId,
        bytes32 commitmentHash,
        uint8 reasonCode,
        bytes32 nonce
    ) internal returns (bytes32 proposalId, bytes32 operationHash) {
        operationHash = computeOperationHash(
            operationType,
            verificationId,
            commitmentHash,
            reasonCode
        );
        if (executedOperations[operationHash]) {
            revert OperationAlreadyExecuted(operationHash);
        }

        bytes32 existingActiveId = activeProposalForOperation[operationHash];
        if (existingActiveId != bytes32(0)) {
            Proposal storage existing = _proposals[existingActiveId];
            if (!existing.executed && !existing.cancelled && !existing.expired && block.timestamp < existing.expiresAt) {
                revert DuplicateActiveProposal(operationHash, existingActiveId);
            }
        }

        proposalId = computeProposalId(operationHash, nonce);
        if (_proposals[proposalId].createdAt != 0) {
            revert ProposalAlreadyExists(proposalId);
        }

        uint256 createdAt = block.timestamp;
        uint256 expiresAt = createdAt + proposalExpiryDuration;

        _proposals[proposalId] = Proposal({
            proposalId: proposalId,
            operationHash: operationHash,
            operationType: operationType,
            verificationId: verificationId,
            commitmentHash: commitmentHash,
            reasonCode: reasonCode,
            proposer: msg.sender,
            createdAt: createdAt,
            expiresAt: expiresAt,
            approvalCount: 0,
            executed: false,
            cancelled: false,
            expired: false,
            executedAt: 0,
            executedBy: address(0),
            cancelledAt: 0,
            cancelledBy: address(0)
        });

        activeProposalForOperation[operationHash] = proposalId;
        totalProposals += 1;

        emit ProposalCreated(
            proposalId,
            operationHash,
            operationType,
            verificationId,
            msg.sender,
            createdAt,
            expiresAt
        );
    }
}
