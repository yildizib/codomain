# F-014 · Connect existing domains tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-4)

Parent item: **F-014**. Start after: [F-003](../F-003-platform-subdomains/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-014/T1 | Developer | K1 | Parent prerequisites | Capture domain source, ownership, paid access and declared wildcard routing. | Pending |
| F-014/T2 | Developer | K2 | F-014/T1 | Provide the DNS record and target and verify control of the full hostname. | Pending |
| F-014/T3 | Developer | K3 | F-014/T2 | Attach a verified hostname to an existing site while preserving existing publications. | Pending |
| F-014/T4 | Developer | K1–K3 | F-014/T1, F-014/T2, F-014/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-014/T5 | Tester | K1–K4 | F-014/T4 | Exercise correct and missing DNS and verify pending onboarding leaves existing addresses serving. | Pending |
| F-014/T6 | Reviewer | K1–K4 | F-014/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-014/T7 | Product Owner | K1–K4 | F-014/T5, F-014/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
