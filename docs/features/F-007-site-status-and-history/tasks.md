# F-007 · Site status and history tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-2)

Parent item: **F-007**. Start after: [F-006](../F-006-approved-publication/plan.md). Coordinate the failed-update integration check with [F-008](../F-008-updates-rollback-and-offline-control/tasks.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-007/T1 | Developer | K1 | Parent prerequisites | Read site history and per-host state with account ownership checks. | Pending |
| F-007/T2 | Developer | K2 | F-007/T1 | Expose separate scan, preview, version and publication outcomes from product records. | Pending |
| F-007/T3 | Developer | K3 | F-007/T2 | Display available preview and live URLs and ordered version history in the dashboard. | Pending |
| F-007/T4 | Developer | K1–K3 | F-007/T1, F-007/T2, F-007/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-007/T5 | Tester | K1–K4 | F-007/T4 | Check a completed scan before publication and a failed update while the old version remains live. | Pending |
| F-007/T6 | Reviewer | K1–K4 | F-007/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-007/T7 | Product Owner | K1–K4 | F-007/T5, F-007/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
