# F-007 · Site status and history tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-2)

Parent item: **F-007**. Start after: [F-006](../F-006-approved-publication/plan.md). Coordinate the failed-update integration check with [F-008](../F-008-updates-rollback-and-offline-control/tasks.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-007/T1 | f007_developer | K1 | F-006 merged source | Implemented owner-scoped site details and per-host state. Worktree `.worktrees/f-007`, branch `codex/feature/site-status-history-32`. | Tamamlandı |
| F-007/T2 | f007_developer | K2 | F-007/T1, F-008 integrated | Added definitive F-008 failures to the same site snapshot as the separate scan, preview, version and publication records. | Tamamlandı |
| F-007/T3 | f007_developer | K3 | F-007/T2 | Distinct publication, rollback, offline and safe failure history passed focused tests with eligible live links. | Tamamlandı |
| F-007/T4 | f007_developer | K1–K4 | F-007/T1, F-007/T2, F-007/T3 | Combined build, lint, format, 27 ordinary tests and 104/104 changed executable lines passed. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-007/T6 | f007_reviewer | K1–K4 | F-007/T4 | Review the combined exact candidate and record the Architect's assessment. | Sürüyor |
| F-007/T5 | Tester | K1–K4 local | F-007/T6 | Reconfirm ownership, prepublication preview and failure of a later scan while the previous version stays live. | Bekliyor |
| F-007/T9 | Tester | K4 integrated | F-007/T5, F-008 | Verify a failed publication switch appears once while the previous selection and live bytes are preserved. | Bekliyor |
| F-007/T8 | Developer | K1–K4 | F-007/T9 | Verify mandatory CI after Tester PASS or record why CI is inapplicable. | Bekliyor |
| F-007/T7 | Product Owner | K1–K4 | F-007/T8 | Decide acceptance against the tested revision and record the reports and evidence. | Bekliyor |
| F-007/T10 | Developer | K1–K4 | F-007/T7 | Integrate the accepted candidate in PR #34, close #32 and record task worktree and branch cleanup. | Bekliyor |

## Reopened tasks

- F-007/T4 and T6 · Candidate `864a631` passed the focused and serial suites. The Reviewer identified an HTTP fixture port already used by the worker-crash case and the ordinary parallel suite failed to finish. The Developer corrected port selection and bounded teardown. Both site status and worker crash ran in the successful parallel regression run. T6 remains open for re-review of the corrected candidate.
- F-007/T2–T6 · The corrected local candidate `9d966d2` cleared review and independent tests. Reopened to integrate the durable failed-switch and history records now available from F-008. [Draft PR #34](https://github.com/yildizib/codomain/pull/34) preserves that evidence.
