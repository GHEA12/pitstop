// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// @title PitStopRegistry
/// @notice The console's project book. Registering a project records its name,
///         its dApp contract, its sponsor, its per-user quota and its
///         activation state. Every state change emits an event so the console
///         and the judges can replay what happened, in order.
contract PitStopRegistry {
    struct Project {
        address owner;
        string name;
        address dapp; // the contract users interact with
        address sponsor; // who covers gas once the native path is wired
        address quotaVault; // PitStopQuotaVault enforcing the per-user cap
        uint256 quotaPerUser; // sponsored actions allowed per user
        bool activated; // pump open
        uint256 registeredAt;
    }

    Project[] public projects;

    mapping(address => uint256[]) public projectsByOwner;

    event ProjectRegistered(
        uint256 indexed projectId,
        address indexed owner,
        string name,
        address dapp,
        address sponsor,
        address quotaVault,
        uint256 quotaPerUser
    );
    event ProjectActivated(uint256 indexed projectId, address indexed owner);
    event QuotaUpdated(uint256 indexed projectId, uint256 quotaPerUser);
    event SponsorUpdated(uint256 indexed projectId, address sponsor);

    error NotProjectOwner(uint256 projectId, address caller);
    error UnknownProject(uint256 projectId);
    error AlreadyActivated(uint256 projectId);
    error ZeroAddress();
    error ZeroQuota();

    modifier onlyKnown(uint256 projectId) {
        if (projectId >= projects.length) revert UnknownProject(projectId);
        _;
    }

    modifier onlyOwner(uint256 projectId) {
        if (msg.sender != projects[projectId].owner) {
            revert NotProjectOwner(projectId, msg.sender);
        }
        _;
    }

    function registerProject(
        string calldata name,
        address dapp,
        address sponsor,
        address quotaVault,
        uint256 quotaPerUser
    ) external returns (uint256 projectId) {
        if (dapp == address(0) || sponsor == address(0) || quotaVault == address(0)) {
            revert ZeroAddress();
        }
        if (quotaPerUser == 0) revert ZeroQuota();

        projectId = projects.length;
        projects.push(
            Project({
                owner: msg.sender,
                name: name,
                dapp: dapp,
                sponsor: sponsor,
                quotaVault: quotaVault,
                quotaPerUser: quotaPerUser,
                activated: false,
                registeredAt: block.timestamp
            })
        );
        projectsByOwner[msg.sender].push(projectId);

        emit ProjectRegistered(projectId, msg.sender, name, dapp, sponsor, quotaVault, quotaPerUser);
    }

    /// @notice Opens the pump. In the full flow this is the console action that
    ///         accompanies the single native activation transaction; the
    ///         registry records the resulting state so anyone can verify it.
    function markActivated(uint256 projectId) external onlyKnown(projectId) onlyOwner(projectId) {
        if (projects[projectId].activated) revert AlreadyActivated(projectId);
        projects[projectId].activated = true;
        emit ProjectActivated(projectId, msg.sender);
    }

    function setQuota(uint256 projectId, uint256 quotaPerUser)
        external
        onlyKnown(projectId)
        onlyOwner(projectId)
    {
        if (quotaPerUser == 0) revert ZeroQuota();
        projects[projectId].quotaPerUser = quotaPerUser;
        emit QuotaUpdated(projectId, quotaPerUser);
    }

    function setSponsor(uint256 projectId, address sponsor)
        external
        onlyKnown(projectId)
        onlyOwner(projectId)
    {
        if (sponsor == address(0)) revert ZeroAddress();
        projects[projectId].sponsor = sponsor;
        emit SponsorUpdated(projectId, sponsor);
    }

    function projectCount() external view returns (uint256) {
        return projects.length;
    }

    function getProject(uint256 projectId)
        external
        view
        onlyKnown(projectId)
        returns (Project memory)
    {
        return projects[projectId];
    }

    function ownerProjects(address owner) external view returns (uint256[] memory) {
        return projectsByOwner[owner];
    }
}
