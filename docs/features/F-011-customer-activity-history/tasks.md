# F-011 · Customer activity history tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-011**. Start after: [T-002](../T-002-production-deployment/plan.md), [F-002](../F-002-mcp-credentials/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md). Use a real deletion from [F-009](../F-009-version-retention/tasks.md) in the history check. Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-011/T1 | Developer | K1 | Parent prerequisites | Agree history retention and capture entity transitions atomically with state changes. | Pending |
| F-011/T2 | Developer | K2 | F-011/T1 | Record authenticated MCP connections and actions with resource, time, source and outcome. | Pending |
| F-011/T3 | Developer | K3 | F-011/T2 | Serve only the account's activity while retaining deletion history and excluding secrets. | Pending |
| F-011/T4 | Developer | K1–K3 | F-011/T1, F-011/T2, F-011/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-011/T5 | Tester | K1–K4 | F-011/T4 | Compare two accounts, a deletion and a failed action and inspect history for exposed secrets. | Pending |
| F-011/T6 | Reviewer | K1–K4 | F-011/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-011/T7 | Product Owner | K1–K4 | F-011/T5, F-011/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
