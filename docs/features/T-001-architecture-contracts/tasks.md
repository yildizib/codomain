# T-001 · Architecture contracts tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **T-001**. Start after: None. Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-001/T1 | Architect | K1 | Parent prerequisites | Map the three NestJS processes, shared TypeORM schema, Caddy ingress and persistent volumes. | Sürüyor · [chore/architecture-contracts-15](https://github.com/yildizib/codomain/issues/15) · worktree <code>.worktrees/t-001</code> |
| T-001/T2 | Architect | K2 | T-001/T1 | Define hostname membership, site-wide versions, per-host availability and history transactions. | Pending |
| T-001/T3 | Architect | K3 | T-001/T2 | Resolve upload transport, approval binding and platform TLS with the PO and record the ADRs. | Pending |
| T-001/T4 | Architect | K1–K3 | T-001/T1, T-001/T2, T-001/T3 | Freeze the architecture document revision and map each decision and open question to its owning feature. | Pending |
| T-001/T5 | Tester | K1–K4 | T-001/T4 | Walk one successful upload and one changed-content approval through the contracts. | Pending |
| T-001/T6 | Reviewer | K1–K4 | T-001/T4 | Review the contracts for consistency with the product brief and include the Architect's assessment of the fixed revision. | Pending |
| T-001/T7 | Product Owner | K1–K4 | T-001/T5, T-001/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
