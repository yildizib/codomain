# F-010 · Account recovery and permissions tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-010**. Start after: [F-001](../F-001-account-registration/plan.md), [F-002](../F-002-mcp-credentials/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md), [F-009](../F-009-version-retention/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-010/T1 | Developer | K1 | Parent prerequisites | Deliver the dashboard reset request and password replacement flow. | Pending |
| F-010/T2 | Developer | K2 | F-010/T1 | Enforce active and inactive access across dashboard commands and MCP authentication. | Pending |
| F-010/T3 | Developer | K3 | F-010/T2 | Preserve read access and the single-publication offline operation for inactive accounts. | Pending |
| F-010/T4 | Developer | K1–K3 | F-010/T1, F-010/T2, F-010/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-010/T5 | Tester | K1–K4 | F-010/T4 | Reset a password and exercise both account states including a token issued before deactivation. | Pending |
| F-010/T6 | Reviewer | K1–K4 | F-010/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-010/T7 | Product Owner | K1–K4 | F-010/T5, F-010/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
