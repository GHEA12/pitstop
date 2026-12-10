// PitStop deployment on Pharos Atlantic Testnet (Chain ID 688689).
// Source of truth: ../DEPLOYMENTS.md in this repository.
window.PITSTOP_CONFIG = {
  chainId: 688689,
  chainIdHex: "0xa8231",
  rpcUrl: "https://atlantic.dplabs-internal.com",
  explorer: "https://atlantic.pharosscan.xyz",
  contracts: {
    registry: "0xb2b16c95513972593eF43Fa7456780AeC18Fcb89",
    demoProjectId: 0
  },
  // Registry deployment block on Atlantic (see DEPLOYMENTS.md). Activity
  // log queries start here; nothing PitStop exists before it.
  activityFromBlock: 34301617,
  // Boundary evidence recorded on Atlantic on 2026-12-10 (see DEPLOYMENTS.md).
  evidence: [
    { label: "Activation recorded", tx: "0x90a6210cf5440543053406ddb13048f1c0578f0f0b68223f6108d0c0e28de5f4" },
    { label: "Action 1 of 3, inside quota", tx: "0x4d869fd62ab0ac839dc6bbaee6f11d1328db69a0dcd4ad051b51a14c36eee0a0" },
    { label: "Action 3 of 3, tank hits empty", tx: "0x9c8678dfc32494eaf24bc48a8f1ca05049fcb3e4e9270700990db2e9253d677b" },
    { label: "Action 4, refused: QuotaExceeded revert", tx: "0x807031b2af7ce9d2aa6c2da096ced396aab5d6e5fb4db78e1bc7d2366f756d92" }
  ],
  abis: {
    registry: [
      "function projectCount() view returns (uint256)",
      "function getProject(uint256) view returns (tuple(address owner,string name,address dapp,address sponsor,address quotaVault,uint256 quotaPerUser,bool activated,uint256 registeredAt))",
      "function registerProject(string,address,address,address,uint256) returns (uint256)",
      "function markActivated(uint256)",
      "event ProjectRegistered(uint256 indexed projectId, address indexed owner, string name, address dapp, address sponsor, address quotaVault, uint256 quotaPerUser)",
      "event ProjectActivated(uint256 indexed projectId, address indexed owner)",
      "event QuotaUpdated(uint256 indexed projectId, uint256 quotaPerUser)",
      "event SponsorUpdated(uint256 indexed projectId, address sponsor)"
    ],
    vault: [
      "function owner() view returns (address)",
      "function gate() view returns (address)",
      "function quotaPerUser() view returns (uint256)",
      "function usedBy(address) view returns (uint256)",
      "function remaining(address) view returns (uint256)",
      "function resetUser(address)",
      "event QuotaConsumed(address indexed user, uint256 used, uint256 quota)",
      "event QuotaReset(address indexed user)",
      "event QuotaUpdated(uint256 quotaPerUser)",
      "event GateUpdated(address gate)"
    ],
    demoApp: [
      "function signGuestbook(string)",
      "function entryCount() view returns (uint256)",
      "function lapsBy(address) view returns (uint256)",
      "event GuestbookSigned(address indexed user, uint256 indexed entryId, string message)",
      "event LapRecorded(address indexed user, uint256 lap)"
    ]
  }
};
