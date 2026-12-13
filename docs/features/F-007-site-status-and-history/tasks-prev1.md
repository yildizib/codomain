# F-007 · Site status and history tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-2)

Parent item: **F-007**. Start after: [F-006](../F-006-approved-publication/plan-prev1.md). Coordinate the failed-update integration check with [F-008](../F-008-updates-rollback-and-offline-control/tasks-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-007/T1 | f007_developer | K1 | F-006 merged source | Implemented owner-scoped site details and per-host state. Worktree `.worktrees/f-007`, branch `codex/feature/site-status-history-32`. | Completed |
| F-007/T2 | f007_developer | K2 | F-007/T1, F-008 integrated | Added definitive F-008 failures to the same site snapshot as the separate scan, preview, version and publication records. | Completed |
| F-007/T3 | f007_developer | K3 | F-007/T2 | Distinct publication, rollback, offline and safe failure history passed focused tests with eligible live links. | Completed |
| F-007/T4 | f007_developer | K1–K4 | F-007/T1, F-007/T2, F-007/T3 | Combined build, lint, format, 27 ordinary tests and 104/104 changed executable lines passed. [Developer evidence](teslim-kaydi.md#developer-evidence). | Completed |
| F-007/T6 | f007_reviewer | K1–K4 | F-007/T4 | Reviewer and Architect cleared `4488d99`. [Evidence](https://github.com/yildizib/codomain/pull/34). | Completed |
| F-007/T5 | f007_tester | K1–K4 local | F-007/T6 | Independent `4488d99` test verified ownership, preview issuance and failure of a later scan while the prior version was served. [Evidence](https://github.com/yildizib/codomain/pull/34). | Completed |
| F-007/T9 | f007_tester | K4 integrated | F-007/T5, F-008 | Independent `4488d99` test verified one visible failure after retry, unchanged selected version and the same previous bytes over trusted local Caddy HTTPS. [Evidence](https://github.com/yildizib/codomain/pull/34). | Completed |
| F-007/T8 | Developer | K1–K4 | F-007/T9 | Application CI inapplicable. No tracked workflow and no required develop rule. | Completed |
| F-007/T7 | Product Owner | K1–K4 | F-007/T8 | Accepted tested source `4488d99` with all K1–K4 PASS. [Acceptance](teslim-kaydi.md#final-acceptance). | Completed |
| F-007/T10 | f007_developer | K1–K4 | F-007/T7 | Integrate [PR #34](https://github.com/yildizib/codomain/pull/34) and record worktree and branch cleanup in [issue #32](https://github.com/yildizib/codomain/issues/32). | Completed · [closure evidence](https://github.com/yildizib/codomain/issues/32#issuecomment-7433835592) |

## Reopened tasks

- F-007/T4 and T6 · Candidate `864a631` passed the focused and serial suites. The Reviewer identified an HTTP fixture port already used by the worker-crash case and the ordinary parallel suite failed to finish. The Developer corrected port selection and bounded teardown. Both site status and worker crash ran in the successful parallel regression run. T6 remains open for re-review of the corrected candidate.
- F-007/T2–T6 · The corrected local candidate `9d966d2` cleared review and independent tests. Reopened to integrate the durable failed-switch and history records now available from F-008. Combined candidate `4488d99` passed review and independent testing. [Evidence](https://github.com/yildizib/codomain/pull/34).
