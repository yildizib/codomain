# F-008 · Updates rollback and offline control tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-2)

Parent item: **F-008**. Start after: [F-006](../F-006-approved-publication/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-008/T1 | Developer | K1 | Parent prerequisites | Implement approved updates and rollback of the shared live version with atomic history. | Pending |
| F-008/T2 | Developer | K2 | F-008/T1 | Deactivate only the selected publication and preserve independent routing state. | Pending |
| F-008/T3 | Developer | K3 | F-008/T2 | Apply failure handling and concurrent transitions across linked online and offline hostnames. | Pending |
| F-008/T4 | Developer | K1–K3 | F-008/T1, F-008/T2, F-008/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-008/T5 | Tester | K1–K4 | F-008/T4 | Publish two versions, roll back, force a failure and verify disabled addresses stay offline. | Pending |
| F-008/T6 | Reviewer | K1–K4 | F-008/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-008/T7 | Product Owner | K1–K4 | F-008/T5, F-008/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
