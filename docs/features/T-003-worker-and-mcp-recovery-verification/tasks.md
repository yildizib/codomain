# T-003 · Worker and MCP recovery verification tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-5)

Parent item: **T-003**. Start after: [F-004](../F-004-durable-mcp-uploads/plan.md), [F-005](../F-005-scanning-and-preview/plan.md), [F-006](../F-006-approved-publication/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-003/T1 | Tester | K1 | Parent prerequisites | Prepare a fixed candidate with two MCP instances, competing workers and an accepted upload. | Pending |
| T-003/T2 | Tester | K2 | T-003/T1 | Resume the operation through the second MCP instance and compare its identity and state. | Pending |
| T-003/T3 | Tester | K3 | T-003/T2 | Interrupt a lease holder, reclaim its job and attempt stale completion. | Pending |
| T-003/T4 | Tester | K4 | T-003/T3 | Reconcile durable bytes, job records, versions and publication effects after restart and retry. | Pending |
| T-003/T5 | Reviewer | K1–K4 | T-003/T4 | Review the recorded candidate, evidence and Architect assessment against the applicable MVP criteria. | Pending |
| T-003/T6 | Product Owner | K1–K4 | T-003/T4, T-003/T5 | Decide acceptance from the evidence, record unresolved findings and link the verified commit. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
