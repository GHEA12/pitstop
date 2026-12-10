// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {PitStopQuotaVault} from "./PitStopQuotaVault.sol";

/// @title PitStopDemoApp
/// @notice The small dApp users play with at the pit stop. Every state-changing
///         action passes through the quota vault first, so the per-user cap is
///         enforced on-chain on every call, sponsored or not.
///         - `signGuestbook` is the happy-path action: cheap, easy to verify.
///         - `forcedRevert` exists so the fee rule for application-level
///           reverts can be demonstrated honestly: the call consumes quota,
///           then reverts, exactly like a real app bug would.
contract PitStopDemoApp {
    PitStopQuotaVault public immutable vault;

    struct Entry {
        address user;
        string message;
        uint256 at;
    }

    Entry[] public entries;

    mapping(address => uint256) public lapsBy;

    event GuestbookSigned(address indexed user, uint256 indexed entryId, string message);
    event LapRecorded(address indexed user, uint256 lap);

    error DemoRevert();

    constructor(address vault_) {
        vault = PitStopQuotaVault(vault_);
    }

    /// @notice One sponsored-style action. The vault gate runs first: if the
    ///         user's tank is empty this reverts with QuotaExceeded before any
    ///         state changes.
    function signGuestbook(string calldata message) external {
        vault.checkAndConsume(msg.sender);
        uint256 entryId = entries.length;
        entries.push(Entry({user: msg.sender, message: message, at: block.timestamp}));
        lapsBy[msg.sender] += 1;
        emit GuestbookSigned(msg.sender, entryId, message);
        emit LapRecorded(msg.sender, lapsBy[msg.sender]);
    }

    /// @notice Intentional application-level revert, for the fee-rule demo.
    ///         In the native sponsored path the sponsor still pays gas for a
    ///         reverted transaction; here the call simply reverts, and the
    ///         vault increment rolls back with it, as EVM semantics dictate.
    function forcedRevert() external {
        vault.checkAndConsume(msg.sender);
        revert DemoRevert();
    }

    function entryCount() external view returns (uint256) {
        return entries.length;
    }

    function getEntry(uint256 entryId) external view returns (Entry memory) {
        return entries[entryId];
    }
}
