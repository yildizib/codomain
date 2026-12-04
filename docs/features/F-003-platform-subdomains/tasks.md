# F-003 · Platform subdomains tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **F-003**. Start after: [F-001](../F-001-account-registration/plan.md), [F-002](../F-002-mcp-credentials/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-003/T1 | Developer | K1 | Parent prerequisites | Store unique full hostnames and associate them with the owning site and account. | Pending |
| F-003/T2 | Developer | K2 | F-003/T1 | Allocate against the account allowance transactionally across competing requests. | Pending |
| F-003/T3 | Developer | K3 | F-003/T2 | Expose name choice, generated suggestions and availability through dashboard and MCP. | Pending |
| F-003/T4 | Developer | K1–K3 | F-003/T1, F-003/T2, F-003/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-003/T5 | Tester | K1–K4 | F-003/T4 | Race allocation across channels for one remaining slot and for the same hostname. | Pending |
| F-003/T6 | Reviewer | K1–K4 | F-003/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-003/T7 | Product Owner | K1–K4 | F-003/T5, F-003/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
