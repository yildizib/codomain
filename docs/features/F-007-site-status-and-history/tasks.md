# F-007 · Site status and history tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-2)

Parent item: **F-007**. Start after: [F-006](../F-006-approved-publication/plan.md). Coordinate the failed-update integration check with [F-008](../F-008-updates-rollback-and-offline-control/tasks.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-007/T1 | f007_developer | K1 | F-006 merged source | Implemented owner-scoped site details and per-host state. Worktree `.worktrees/f-007`, branch `codex/feature/site-status-history-32`. | Tamamlandı |
| F-007/T2 | f007_developer | K2 | F-007/T1 | Implemented distinct persisted scan, preview, version and publication outcomes. Uses the T1 branch and worktree. | Tamamlandı |
| F-007/T3 | f007_developer | K3 | F-007/T2 | Implemented explicit preview issuance, eligible live links and ordered shared history. Uses the T1 branch and worktree. | Tamamlandı |
| F-007/T4 | f007_developer | K1–K4 local | F-007/T1, F-007/T2, F-007/T3 | Build, lint, format and four focused cases passed. The serial regression suite passed 27 tests with one opt-in ClamAV case skipped. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-007/T6 | Reviewer | K1–K4 local | F-007/T4 | Review exact candidate and include the Architect's assessment. | Bekliyor |
| F-007/T5 | Tester | K1–K4 local | F-007/T6 | Verify ownership, prepublication preview and the failed later scan while the previous version stays live. | Bekliyor |
| F-007/T9 | Tester | K4 integrated | F-007/T5, F-008 | Verify the planned failed publication switch against the previously live version. | Bekliyor |
| F-007/T8 | Developer | K1–K4 | F-007/T9 | Verify mandatory CI after Tester PASS or record why CI is inapplicable. | Bekliyor |
| F-007/T7 | Product Owner | K1–K4 | F-007/T8 | Decide acceptance against the tested revision and record the reports and evidence. | Bekliyor |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
