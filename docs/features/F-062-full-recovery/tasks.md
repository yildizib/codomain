# F-062 · T12.03 — Checklist

[Plan](plan.md) · [Delivery record](delivery-record.md)

- [ ] T12.03a: Verify the selected chain, target admission, isolated PostgreSQL and file restoration, fresh Redis, and switch-over/switch-back.
- [ ] T12.03b: Apply later deletion, revocation, suspension, password and recovery-code evidence; reconstruct safe work only.
  - [x] Apply protected customer session revocations, password renewal, consumed administrator recovery codes and MCP revocations; retire restored private links and identity challenges.
  - [x] Require independent evidence for pending changes found in the archive; replay account/site suspension and administrator site-deletion deadlines.
  - [ ] Apply permanent deletions and account deletion transitions, preserve version high-water marks, and verify that only safe work is reconstructed.
- [ ] Record exact-candidate checks, disposable acceptance, cleanup, and the timed clean-VPS procedure.
