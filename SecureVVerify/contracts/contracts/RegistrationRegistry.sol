// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title RegistrationRegistry
 * @notice Stores the registration status of vehicles using protected identifiers.
 */
contract RegistrationRegistry is AccessControl {
    bytes32 public constant GOVERNANCE_ROLE = keccak256("GOVERNANCE_ROLE");

    enum Status { UNKNOWN, ACTIVE, SUSPENDED, REVOKED }

    struct Vehicle {
        Status status;
        uint256 lastUpdated;
    }

    bool public isInitialized;
    address public governanceAddress;

    // Mapping from protectedIdentifier (salted hash) to Vehicle data
    mapping(bytes32 => Vehicle) private _vehicles;

    event VehicleRegistered(bytes32 indexed protectedIdentifier, Status status);
    event StatusUpdated(bytes32 indexed protectedIdentifier, Status oldStatus, Status newStatus);
    event GovernanceConfigured(address indexed governanceAddress);

    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /**
     * @notice Initializes the Governance contract link.
     * @dev Restricted to DEFAULT_ADMIN_ROLE. Can only be called once.
     */
    function setGovernanceAddress(address _governanceAddress) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(_governanceAddress != address(0), "Governance address cannot be zero");
        require(!isInitialized, "Governance already configured");

        governanceAddress = _governanceAddress;
        isInitialized = true;
        _grantRole(GOVERNANCE_ROLE, _governanceAddress);

        emit GovernanceConfigured(_governanceAddress);
    }

    /**
     * @notice Register a new vehicle.
     * @param protectedIdentifier The salted hash of the registration number.
     * @param status Initial status (typically ACTIVE).
     */
    function registerVehicle(bytes32 protectedIdentifier, Status status) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(_vehicles[protectedIdentifier].status == Status.UNKNOWN, "Vehicle already registered");
        
        _vehicles[protectedIdentifier] = Vehicle({
            status: status,
            lastUpdated: block.timestamp
        });

        emit VehicleRegistered(protectedIdentifier, status);
    }

    /**
     * @notice Returns the current status of a vehicle.
     */
    function getStatus(bytes32 protectedIdentifier) external view returns (Status) {
        return _vehicles[protectedIdentifier].status;
    }

    /**
     * @notice Updates vehicle status. Restricted to the Governance contract.
     */
    function updateStatus(bytes32 protectedIdentifier, Status newStatus) external onlyRole(GOVERNANCE_ROLE) {
        require(isInitialized, "Registry not yet initialized");
        Status oldStatus = _vehicles[protectedIdentifier].status;
        require(oldStatus != newStatus, "New status must be different from current status");

        _vehicles[protectedIdentifier] = Vehicle({
            status: newStatus,
            lastUpdated: block.timestamp
        });

        emit StatusUpdated(protectedIdentifier, oldStatus, newStatus);
    }
}
