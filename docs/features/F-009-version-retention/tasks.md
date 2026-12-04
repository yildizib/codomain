# F-009 · Version retention tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-2)

Parent item: **F-009**. Start after: [F-007](../F-007-site-status-and-history/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-009/T1 | Developer | K1 | Parent prerequisites | Resolve counting and deletion of older live versions with the PO. | Pending |
| F-009/T2 | Developer | K2 | F-009/T1 | Deliver account-scoped listing and deletion in both dashboard and MCP. | Pending |
| F-009/T3 | Developer | K3 | F-009/T2 | Apply site-wide pruning and protect referenced content during publication or rollback. | Pending |
| F-009/T4 | Developer | K1–K3 | F-009/T1, F-009/T2, F-009/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-009/T5 | Tester | K1–K4 | F-009/T4 | Exercise the 50-to-51 boundary and deletion of a selected live version under the approved rule. | Pending |
| F-009/T6 | Reviewer | K1–K4 | F-009/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-009/T7 | Product Owner | K1–K4 | F-009/T5, F-009/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
