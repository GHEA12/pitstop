# PitStop deployments and evidence, Atlantic Testnet (Chain ID 688689)

Deployed 2026-12-10 from the spike account 0x90A4188337803728b02C1544b56bA49c2d76B9E3 via `forge create` (forge script fails against the Atlantic RPC with PARAM_VERIFY_ERROR on block params; forge create works, same as the spike).

## Contracts

| Contract | Address | Deploy tx |
| --- | --- | --- |
| PitStopRegistry | 0xb2b16c95513972593eF43Fa7456780AeC18Fcb89 | 0x50bc11faf6ec81819d94a3899c461cf97367107d8e4f7790138b7d313b6bcb63 |
| PitStopQuotaVault (quota 3) | 0x030124C9C09EBd2E0A0800d1f564Fe729D1810e8 | 0x66b745b9392dd7d169eefb749208fd90744779e1785dffa75b0802b3634bbd7a |
| PitStopDemoApp | 0x704B25f0e2d80c276638d07EFBd988cfE9C4c716 | 0x13e9f47e738dff4aad4b4c51f6d5d90e3c2d90b5208a86def6b649659097f84f |

## Wiring transactions

| Step | Tx | Result |
| --- | --- | --- |
| vault.setGate(demoApp) | 0x80205932b8172ed0fe9587f37eba9ad58721af67ab2e806506faeac7cc139de7 | success |
| registry.registerProject("PitStop Demo Crew", quota 3) | 0x53f8d8db30322edd45b20bab6f94d95321fe7da8c2c7f526258b1db17add9bd6 | success, projectId 0 |
| registry.markActivated(0) | 0x90a6210cf5440543053406ddb13048f1c0578f0f0b68223f6108d0c0e28de5f4 | success |

## Quota evidence sequence (user = spike account, quota 3)

| # | Action | Tx | Result |
| --- | --- | --- | --- |
| 1 | signGuestbook("Pit stop open") | 0x4d869fd62ab0ac839dc6bbaee6f11d1328db69a0dcd4ad051b51a14c36eee0a0 | success, used 1/3 |
| 2 | signGuestbook("Second lap...") | 0x065f3f2751e3a6a8d6c0c9252b14fcdff149f53538a9167faab2f87c38deaa1f | success, used 2/3 |
| 3 | signGuestbook("Third lap...") | 0x9c8678dfc32494eaf24bc48a8f1ca05049fcb3e4e9270700990db2e9253d677b | success, used 3/3 |
| 4 | signGuestbook("One lap too many") | 0x807031b2af7ce9d2aa6c2da096ced396aab5d6e5fb4db78e1bc7d2366f756d92 | REVERTED on-chain (receipt status 0x0), QuotaExceeded |

Verify any row at https://atlantic.pharosscan.xyz/tx/<hash>. After the sequence, vault.remaining(spike) reads 0 and entryCount is 3: the refused attempt changed nothing.

Note: these are standard transactions demonstrating the quota layer. The native sponsored (type 0x53) versions of the same flow wait on the official PaymentContext publication; see ../NOTES-2026-12-10.md.

Local tests: `forge test` in contracts/ passes 8/8, including the QuotaExceeded revert and per-user isolation.
