# PitStop: Sponsorship Console for Pharos Atlantic

**Your dApp pulls in once. Your users never pay gas again.**

PitStop is a sponsorship console (Track B) for the Build Gasless on Pharos challenge, styled as a racing pit stop. A project registers once, opens its pump with a single activation, and after that its users transact while a per-user fuel gauge, the quota, stops anyone from draining the tank. When a user tries to draw past their quota, the pump refuses, and that refusal is a real on-chain revert anyone can open in the explorer.

## Status, honestly (2026-12-10)

The quota layer and the console are built, deployed, and proven on Atlantic with standard transactions, including a real on-chain `QuotaExceeded` revert (see DEPLOYMENTS.md).

The native sponsored path (transaction type 0x53, 8-field PaymentContext) is **not wired yet, because Pharos has not published it**: as of 2026-12-10 the official docs have no sponsor page, the challenge page names no sponsor contract address and gives no PaymentContext layout, the official examples repo has no sponsored-transaction example, and Pharos's "sponsorship is ready" follow-up email has not arrived. Full audit trail: `../NOTES-2026-12-10.md`.

In the console, the sponsored send path lives in exactly one module, `site/js/sponsored.js`, which stays inert until the official layout is published. Every transaction the console sends today is labelled "Standard tx · sponsored path pending Quickstart". Nothing in this entry fakes a sponsored transaction.

## How it works

- **PitStopRegistry** is the project book: name, dApp contract, sponsor, quota vault, per-user quota, activation state. Every change emits an event.
- **PitStopQuotaVault** is the fuel tank and the sponsor-policy adapter: one gate caller (the gated app) consumes quota through `checkAndConsume`, which reverts with `QuotaExceeded` when a user's tank is empty. Enforcement is on-chain; the console only reads and displays.
- **PitStopDemoApp** is the demo dApp: a guestbook action that passes the quota gate first, plus an intentional-revert action for demonstrating fee attribution.
- **The console** (static site, vanilla JS + ethers.js): pit lane (project list with search, filter, sort), pit bay (race card, activation state machine, fuel gauges), on-track demo with per-transaction labels ("Sponsored by PitStop" and "0 Gas" appear on sponsored sends once the native path lands), and the boundary-evidence panel linking the recorded transactions.

## Where quota is enforced, and how to verify

Quota is enforced in `PitStopQuotaVault.checkAndConsume` on Atlantic, called by the demo app at the start of every action. To verify: open the evidence transactions in DEPLOYMENTS.md in the explorer. Actions 1 to 3 succeed (used 1/3, 2/3, 3/3), action 4 is included on-chain with status failed and the `QuotaExceeded` revert, and `remaining(user)` reads 0 afterwards.

## Reproduce

1. Contracts: `cd contracts && forge test` (8 tests, including the quota-exceeded revert). Deploy with `forge create` per contract (the Atlantic RPC rejects forge script's block parameters; see DEPLOYMENTS.md), then wire: `vault.setGate(app)`, `registry.registerProject(...)`, `registry.markActivated(id)`.
2. Console: serve `site/` statically (for example `npx serve site`) and open it. Reads work without a wallet; writes need a wallet on Atlantic (Chain ID 688689), OKX Wallet by default.

## Activation steps (native flow, once the Quickstart lands)

1. Register the project in the console (records sponsor, vault, quota).
2. Send the single native activation transaction for the project address.
3. Users send type 0x53 sponsored transactions carrying the PaymentContext that points at the project's sponsor and this vault's policy.
4. The sponsor pays for approved transactions; application-level reverts still consume quota and charge the payer; over-quota attempts revert with `QuotaExceeded`.

## Layout

- `contracts/`: Solidity sources, Foundry tests, deploy script.
- `site/`: the console (index.html, css, js: config, sponsored, app).
- `DEPLOYMENTS.md`: deployed addresses and the full evidence transaction list.
