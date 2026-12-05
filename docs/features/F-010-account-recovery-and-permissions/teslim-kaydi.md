# Delivery record · F-010

**Item:** Account recovery and permissions · **Phase:** 3 · **Status:** Sürüyor · [Issue #38](https://github.com/yildizib/codomain/issues/38)
**Product Owner:** primary agent · [Main task](../../TASKS.md#phase-3) · [Scope](plan.md) · [Tasks](tasks.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Deliver the dashboard reset request and password replacement flow. | Pending | UNKNOWN |
| K2 | Enforce active and inactive access across dashboard commands and MCP authentication. | Pending | UNKNOWN |
| K3 | Preserve read access and the single-publication offline operation for inactive accounts. | Pending | UNKNOWN |
| K4 | Reset a password and exercise both account states including a token issued before deactivation. | Pending | UNKNOWN |

## Current handoff

2026-12-04 · Planned for Phase 3. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-010/T1 once the listed prerequisites are satisfied. See the feature plan for the acceptance scenario. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-05 · Progress: 0 / 10 leaf tasks complete. F-009 and the other feature prerequisites are integrated. The Product Owner accepted verified dashboard recovery for either account status with atomic session invalidation and the existing permission matrix. Architect is recording ADR-0011 on `codex/feature/account-recovery-38` in `.worktrees/f-010`, based on `1d14c4f187c79d62ea3d0d6fc1577a93fa38fd86`.

2026-12-05 · Progress: 1 / 10 leaf tasks complete. [ADR-0011](../../architecture/adr/0011-dashboard-password-recovery.md) is accepted. Developer `f010_developer` owns T1–T4 in the same worktree. Next is implementation and a frozen test candidate.

2026-12-05 · Progress: 5 / 10 leaf tasks complete. Developer checks passed dashboard recovery, session races and inactive-account publication behavior. Exact Reviewer and Architect assessment precedes independent testing.

2026-12-05 · Progress after reopening: 2 / 10 leaf tasks complete. The review of `664d2b1fab0ae511500b7411bcf34d51e8f3ac5b` blocked on response isolation, password hashing and post-lock session expiry. The Architect approved a focused recovery service with bounded mail delivery and preserved registration behavior. The Developer owns the corrected candidate on the same worktree.

2026-12-05 · Progress after correction: 5 / 10 leaf tasks complete. Developer verified uniform reply while account database work waited, rejection before hashing for invalid or stale recovery tokens, registration mail configuration and fresh session expiry at allocation. Reviewer and Architect assess the corrected candidate before independent testing.

2026-12-05 · Progress after reopening the mailbox-boundary issue: 3 / 10 leaf tasks complete. The Architect cleared the earlier defects on `c90fab683db675021cd4c316ad3c0d4a4eaca719` and required proof of the exact SMTP recipient rather than the normalized login key. The Product Owner approved authenticated mailbox enrollment for legacy accounts lacking that proof. Existing account status and sign-in continue under the same rules.

2026-12-05 · Progress after mailbox correction: 5 / 10 leaf tasks complete. The Developer verified recipient proof across signup, resend, legacy enrollment and recovery. The corrected candidate returns to Reviewer and Architect before independent acceptance.

2026-12-05 · Progress after reopening the module-boundary issue: 3 / 10 leaf tasks complete. On `c618e7356163ddca804c1d142700d2396fc5f4bf`, the Architect cleared persisted mailbox ownership and required moving enrollment work out of the HTTP controller. The setup action is available only for an account without mailbox proof.

2026-12-05 · Progress after recovery module correction: 5 / 10 leaf tasks complete. Developer verified enrollment through the dedicated service and setup visibility before and after mailbox proof. The revised preview fixture mirrors the address field in the migrated account schema. Reviewer and Architect assess the exact candidate before independent acceptance.

## Developer evidence

Build, lint, format and five focused tests passed. The ordinary suite passed 29 tests and skipped the opt-in real ClamAV case. c8 maps 131 of 138 changed executable production lines. Isolated real PostgreSQL and loopback SMTP exercised canonical recovery links, matching public replies, SMTP error and retry, multiple or expired submissions, and the old-signin race. The inactive-owner fixture preserved the existing credential and selected version and served the sibling's old bytes over local HTTP after taking the selected publication offline.

The isolated recovery module passed nine focused tests. The ordinary suite passed 32 tests with one opt-in ClamAV skip. Reproducible c8 mapping covered 167/173 changed executable lines. Registration and recovery use separate delivery bounds with the same configured SMTP. An expired dashboard session produced no allocation writes after lock wait, and a fresh one succeeded.

With exact mailbox binding, build, lint, format and the ordinary 32-pass suite passed again with the same optional ClamAV skip. Nine focused tests passed and the changed executable line mapping was 288/297. Synthetic SMTP envelope checks preserved the case of the verified recipient, rejected stale and wrong-purpose proofs and withheld recovery before legacy enrollment. The populated migration preserved existing verification and the subsequent authenticated enrollment and recovery used the proved mailbox.

After extracting enrollment under the recovery boundary, the full 32-pass suite, nine focused tests, build, lint and format passed. The revised source mapping covered 315/324 changed executable production lines. The UI showed mailbox setup only when the verified address was missing.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Pending |
| Accepted commit and criterion results | Pending |
| Independent Tester and Reviewer reports | Pending |
| Product Owner decision, rationale and closure | Pending |
