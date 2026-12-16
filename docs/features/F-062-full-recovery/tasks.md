# F-062 · T12.03 — Checklist

[Plan](plan.md) · [Delivery record](delivery-record.md)

- [ ] T12.03a: Verify the selected chain, target admission, isolated PostgreSQL and file restoration, fresh Redis, and switch-over/switch-back.
- [ ] T12.03b: Apply later deletion, revocation, suspension, password and recovery-code evidence; reconstruct safe work only.
  - [x] Apply protected customer session revocations, password renewal, consumed administrator recovery codes and MCP revocations; retire restored private links and identity challenges.
  - [x] Require independent evidence for pending changes found in the archive; replay account/site suspension and administrator site-deletion deadlines.
  - [x] Apply permanent site and version deletions to database records and references; reserve numbers from version-deletion evidence.
  - [x] Apply account deletion transitions, check owned snapshot references and file digests, and discard unreferenced files in the isolated copy.
  - [x] Keep restored SMTP and ambiguous operations from replaying; reschedule local SEO analysis after verifying content.
  - [ ] Reconcile current-target version high-water marks.
- [ ] Record exact-candidate checks, disposable acceptance, cleanup, and the timed clean-VPS procedure.
