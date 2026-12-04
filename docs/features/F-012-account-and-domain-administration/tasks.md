# F-012 · Account and domain administration tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-012**. Start after: [F-003](../F-003-platform-subdomains/plan.md), [F-009](../F-009-version-retention/plan.md), [F-010](../F-010-account-recovery-and-permissions/plan.md), [F-011](../F-011-customer-activity-history/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-012/T1 | Developer | K1 | Parent prerequisites | Define disk accounting and hostname reuse with the PO and aggregate per-account usage. | Pending |
| F-012/T2 | Developer | K2 | F-012/T1 | Deliver privileged account and domain activation controls with attributed history. | Pending |
| F-012/T3 | Developer | K3 | F-012/T2 | Deliver domain deactivation and removal for owners through dashboard and MCP. | Pending |
| F-012/T4 | Developer | K1–K3 | F-012/T1, F-012/T2, F-012/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-012/T5 | Tester | K1–K4 | F-012/T4 | Verify domain-type counts, retained versions, disk usage, access boundaries and deletion history. | Pending |
| F-012/T6 | Reviewer | K1–K4 | F-012/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-012/T7 | Product Owner | K1–K4 | F-012/T5, F-012/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
