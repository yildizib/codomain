# Delivery record · F-008

**Item:** Updates rollback and offline control · **Phase:** 2 · **Status:** Tamamlandı · [Issue #33](https://github.com/yildizib/codomain/issues/33)
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-2) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Implement approved updates and rollback of the shared live version with atomic history. | Approved second version and rollback to the retained V1 passed on `e940706`. [Evidence](https://github.com/yildizib/codomain/issues/33#issuecomment-7433744396). | PASS |
| K2 | Deactivate only the selected publication and preserve independent routing state. | The sibling stayed live and repeated offline added no history. [Evidence](https://github.com/yildizib/codomain/issues/33#issuecomment-7433744396). | PASS |
| K3 | Apply failure handling and concurrent transitions across linked online and offline hostnames. | Both write orders and retry after a transient SQL error preserved expected state. [Evidence](https://github.com/yildizib/codomain/issues/33#issuecomment-7433744396). | PASS |
| K4 | Publish two versions, roll back, force a failure and verify disabled addresses stay offline. | Trusted local HTTPS served V2 then V1 after rollback. A failed switch preserved V1 while the offline hostname stayed offline. [Evidence](https://github.com/yildizib/codomain/issues/33#issuecomment-7433744396). | PASS |

## Current handoff

2026-12-04 · Planned for Phase 2. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-008/T1 once the listed prerequisites are satisfied. See the feature plan for the acceptance scenario. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-05 · Progress: 0 / 9 leaf tasks complete. F-006 is integrated. The Architect and Product Owner agreed on rollback approval binding, independent offline state and durable outcomes for definitive switch failures. Branch `codex/feature/rollback-offline-33`, worktree `.worktrees/f-008`, base `97c58bc4843405cddd968f935efde60b0fa3dd70`. The Architect will record the new application contract. This delivery can proceed independently of F-007 final acceptance.

2026-12-05 · Progress: 3 / 9 leaf tasks complete. The Developer implemented T1–T3 under [ADR-0009](../../architecture/adr/0009-approved-rollback-and-publication-outcomes.md). The pre-candidate fixture exercised legacy database migration and local Caddy HTTPS. Next: freeze ordinary test and coverage results for review.

2026-12-05 · Progress: 4 / 9 leaf tasks complete. The integrated Developer checks passed. The candidate advances to review with the Architect before independent acceptance testing.

2026-12-05 · Progress after reopening T1–T4: 0 / 9 leaf tasks complete. On `c06338b3977a6e707aab9bdde5d76b0bbd7235d3`, the Reviewer and Architect found that rollback could publish a never-published sibling and offline retries could record false transitions. The Reviewer also requested evidence that a transient interruption rolls back provisional writes and the original apply can be retried. The Developer owns the revised candidate.

2026-12-05 · Progress after correction: 4 / 9 leaf tasks complete. The Developer corrected the binding, offline no-op and MCP result handling. T6 re-review precedes independent testing.

2026-12-05 · Progress after integration and cleanup: 9 / 9 leaf tasks complete. [PR #35](https://github.com/yildizib/codomain/pull/35) merged into `develop` at `81221f943ec27a5f093921eb48aaf4f2bb3b9a25`. Its tree matches the reviewed and tested `e94070628cd4cef79c30e7060f5e9fa502e242fe`. Issue #33 closed. Its task worktree and local and remote task branches were removed after archiving. [Closure record](https://github.com/yildizib/codomain/issues/33#issuecomment-7433744396).

## Developer evidence

The PostgreSQL fixtures exercised authorization, migration of an existing approval and history record, rollback without recreating a retained version, host availability, both write orderings, and expiry following provisional writes. The local TLS fixture exercised HTTPS routing through Caddy and retained the correct response after taking a sibling hostname offline.

The full instrumented suite passed 26 tests and skipped one opt-in real ClamAV case. The separate local Caddy HTTPS case passed. Build, lint, format and whitespace checks passed. c8 mapped all 218 changed executable production lines to executed statements.

On the corrected source, the ordinary test suite passed 26 cases and skipped the opt-in real ClamAV case. The local Caddy HTTPS case and legacy migration fixture passed. A PostgreSQL fixture raised an SQL error after provisional writes. An independent connection observed the previous state and no added definitive failure record. The identical apply then succeeded. A terminal MCP rejection returned the same error on retry with one durable failure record. Build, lint, format and whitespace checks passed. Reproducible c8 source mapping covered 230/230 changed executable lines.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | The Architect confirmed exact candidate `e940706` against [ADR-0009](../../architecture/adr/0009-approved-rollback-and-publication-outcomes.md). [Review evidence](https://github.com/yildizib/codomain/pull/35). |
| Accepted commit and criterion results | K1–K4 passed on `e94070628cd4cef79c30e7060f5e9fa502e242fe`. |
| Independent Tester and Reviewer reports | [Exact-candidate evidence](https://github.com/yildizib/codomain/pull/35) records the review, ordinary suite, trusted local HTTPS, rollback and failure checks. |
| Repository CI | No tracked application workflow or required develop check applied. |
| Product Owner decision, rationale and closure | Accepted after same-commit review and independent verification of the approval, offline and failure contracts. PR #35 merged and issue #33 closed after task resource cleanup. [Closure record](https://github.com/yildizib/codomain/issues/33#issuecomment-7433744396). |
