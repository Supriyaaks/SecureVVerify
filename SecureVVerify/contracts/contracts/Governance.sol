// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "./RegistrationRegistry.sol";

/**
 * @title Governance
 * @notice Handles 2-of-3 multi-approval workflow for status changes.
 */
contract Governance is AccessControl {
    bytes32 public constant APPROVER_ROLE = keccak256("APPROVER_ROLE");

    RegistrationRegistry public registry;
    uint256 public constant THRESHOLD = 2;

    struct Proposal {
        bytes32 protectedIdentifier;
        RegistrationRegistry.Status newStatus;
        uint256 voteCount;
        bool executed;
        mapping(address => bool) hasVoted;
    }

    uint256 public proposalCount;
    mapping(uint256 => Proposal) public proposals;

    event ProposalCreated(uint256 indexed proposalId, bytes32 protectedIdentifier, RegistrationRegistry.Status newStatus);
    event VoteCast(uint256 indexed proposalId, address indexed voter);
    event ProposalExecuted(uint256 indexed proposalId, bytes32 protectedIdentifier);

    constructor(address _registryAddress) {
        registry = RegistrationRegistry(_registryAddress);
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /**
     * @notice Proposes a status change for a vehicle.
     */
    function proposeChange(bytes32 protectedIdentifier, RegistrationRegistry.Status newStatus)
        external
        onlyRole(APPROVER_ROLE)
    {
        proposalCount++;
        Proposal storage p = proposals[proposalCount];
        p.protectedIdentifier = protectedIdentifier;
        p.newStatus = newStatus;
        p.voteCount = 0;
        p.executed = false;

        emit ProposalCreated(proposalCount, protectedIdentifier, newStatus);
    }

    /**
     * @notice Casts a vote for a specific proposal.
     */
    function castVote(uint256 proposalId) external onlyRole(APPROVER_ROLE) {
        Proposal storage p = proposals[proposalId];
        require(proposalId <= proposalCount && proposalId > 0, "Invalid proposal ID");
        require(!p.executed, "Proposal already executed");
        require(!p.hasVoted[msg.sender], "Already voted on this proposal");

        p.hasVoted[msg.sender] = true;
        p.voteCount++;

        emit VoteCast(proposalId, msg.sender);
    }

    /**
     * @notice Executes the proposal if the 2-of-3 threshold is met.
     */
    function executeProposal(uint256 proposalId) external onlyRole(APPROVER_ROLE) {
        Proposal storage p = proposals[proposalId];
        require(proposalId <= proposalCount && proposalId > 0, "Invalid proposal ID");
        require(p.voteCount >= THRESHOLD, "Threshold not met");
        require(!p.executed, "Already executed");

        p.executed = true;
        registry.updateStatus(p.protectedIdentifier, p.newStatus);

        emit ProposalExecuted(proposalId, p.protectedIdentifier);
    }

    // Helper to check vote count for a proposal
    function getVoteCount(uint256 proposalId) external view returns (uint256) {
        return proposals[proposalId].voteCount;
    }
}
