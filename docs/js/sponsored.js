// PitStop sponsored-transaction module.
//
// This is the ONLY place in the console that will construct native Pharos
// sponsored transactions (type 0x53, built around the 8-field PaymentContext).
//
// Status, 2026-12-10: Pharos has not published the PaymentContext field
// layout, the sponsor contract addresses on Atlantic, or the activation and
// quota calls. The challenge page says they arrive with the official
// Quickstart, and a follow-up email will announce when sponsorship is ready.
// Neither has landed yet (see NOTES-2026-12-10.md in this repository).
//
// Until then this module is deliberately inert: `available` is false and
// `sendSponsored` throws, so the console falls back to standard transactions
// and labels them as standard. When the Quickstart lands, implement
// sendSponsored here, exactly per the official layout, and flip `available`.
window.PitStopSponsored = {
  available: false,
  reason: "Native type 0x53 path pending the official Pharos Quickstart (PaymentContext layout unpublished).",
  async sendSponsored(/* provider, signer, project, action */) {
    throw new Error(this.reason);
  }
};
