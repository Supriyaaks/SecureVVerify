// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title EnvironmentCheck
 * @notice Minimal Phase 1 contract used solely to validate the Solidity compiler,
 *         OpenZeppelin AccessControl import, Hardhat compilation, local deployment,
 *         and Ethers.js interaction in SVV_Person4.
 */
contract EnvironmentCheck is AccessControl {
    string public constant MODULE_NAME = "SecureVVerify-Person4-Foundation";
    uint256 public immutable deployedAt;

    event EnvironmentInitialized(address indexed admin, uint256 timestamp);

    constructor(address initialAdmin) {
        require(initialAdmin != address(0), "EnvironmentCheck: zero admin");
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        deployedAt = block.timestamp;
        emit EnvironmentInitialized(initialAdmin, block.timestamp);
    }
}
