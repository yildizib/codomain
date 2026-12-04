# F-013 · Live quota configuration tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-013**. Start after: [F-003](../F-003-platform-subdomains/plan.md), [F-012](../F-012-account-and-domain-administration/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-013/T1 | Developer | K1 | Parent prerequisites | Resolve reduced-quota behavior and store the setting and audit entry in one transaction. | Pending |
| F-013/T2 | Developer | K2 | F-013/T1 | Load settings at startup, subscribe to committed updates and reload on reconnection. | Pending |
| F-013/T3 | Developer | K3 | F-013/T2 | Use the shared allowance in concurrent dashboard and MCP allocations. | Pending |
| F-013/T4 | Developer | K1–K3 | F-013/T1, F-013/T2, F-013/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-013/T5 | Tester | K1–K4 | F-013/T4 | Change the quota with a disconnected instance, reconnect and race allocations at the boundary. | Pending |
| F-013/T6 | Reviewer | K1–K4 | F-013/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-013/T7 | Product Owner | K1–K4 | F-013/T5, F-013/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
