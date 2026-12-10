// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// @title PitStopQuotaVault
/// @notice The fuel tank. Enforces a per-user cap for one project, on-chain,
///         with a revert when the cap is exceeded. This is the contract a
///         native Pharos sponsor policy points at: the sponsor asks the vault
///         before covering a transaction, and the vault's answer is final.
///         The console only reads and displays; it never decides.
///
///         Design notes:
///         - The cap counts sponsored actions per user (simple to verify,
///           hard to game), matching the registry's quotaPerUser.
///         - `checkAndConsume` is the gate: it reverts with QuotaExceeded
///           when the tank is empty for that user. That revert, included
///           on-chain, is the quota-exceeded evidence the judges verify.
///         - Only the project's authorised gate (the demo app, and later the
///           native sponsor adapter) may consume. The owner sets the gate.
contract PitStopQuotaVault {
    address public owner;
    uint256 public quotaPerUser;

    /// @notice The only caller allowed to consume quota (the gated app).
    address public gate;

    mapping(address => uint256) public usedBy;

    event QuotaConsumed(address indexed user, uint256 used, uint256 quota);
    event GateUpdated(address gate);
    event QuotaUpdated(uint256 quotaPerUser);
    event QuotaReset(address indexed user);

    error QuotaExceeded(address user, uint256 used, uint256 quota);
    error NotGate(address caller);
    error NotOwner(address caller);
    error ZeroQuota();
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner(msg.sender);
        _;
    }

    constructor(uint256 quotaPerUser_, address gate_) {
        if (quotaPerUser_ == 0) revert ZeroQuota();
        if (gate_ == address(0)) revert ZeroAddress();
        owner = msg.sender;
        quotaPerUser = quotaPerUser_;
        gate = gate_;
    }

    function setGate(address gate_) external onlyOwner {
        if (gate_ == address(0)) revert ZeroAddress();
        gate = gate_;
        emit GateUpdated(gate_);
    }

    function setQuota(uint256 quotaPerUser_) external onlyOwner {
        if (quotaPerUser_ == 0) revert ZeroQuota();
        quotaPerUser = quotaPerUser_;
        emit QuotaUpdated(quotaPerUser_);
    }

    /// @notice Refill one user's tank (owner only; a pit crew action).
    function resetUser(address user) external onlyOwner {
        usedBy[user] = 0;
        emit QuotaReset(user);
    }

    /// @notice Remaining sponsored actions for a user.
    function remaining(address user) public view returns (uint256) {
        uint256 used = usedBy[user];
        if (used >= quotaPerUser) return 0;
        return quotaPerUser - used;
    }

    /// @notice The gate. Reverts QuotaExceeded when the user's tank is empty.
    ///         Called by the gated app at the start of every sponsored action,
    ///         so an over-quota attempt fails on-chain, verifiably.
    function checkAndConsume(address user) external returns (uint256 usedAfter) {
        if (msg.sender != gate) revert NotGate(msg.sender);
        if (remaining(user) == 0) revert QuotaExceeded(user, usedBy[user], quotaPerUser);
        usedAfter = ++usedBy[user];
        emit QuotaConsumed(user, usedAfter, quotaPerUser);
    }
}
