# F-002 · MCP credentials tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **F-002**. Start after: [F-001](../F-001-account-registration/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-002/T1 | Developer | K1 | Parent prerequisites | Issue, activate and revoke account-scoped credentials and reveal raw values only at issuance. | Sürüyor · Developer · feature/mcp-credentials-20 · .worktrees/f-002 |
| F-002/T2 | Developer | K2 | F-002/T1 | Enforce active account, valid token and target ownership on each protected request. | Pending |
| F-002/T3 | Developer | K3 | F-002/T2 | Expose token controls and Caddy connection instructions in the dashboard. | Pending |
| F-002/T4 | Developer | K1–K3 | F-002/T1, F-002/T2, F-002/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-002/T5 | Tester | K1–K4 | F-002/T4 | Connect a client, revoke its token and verify subsequent calls and cross-account access are denied. | Pending |
| F-002/T6 | Reviewer | K1–K4 | F-002/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-002/T7 | Product Owner | K1–K4 | F-002/T5, F-002/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
