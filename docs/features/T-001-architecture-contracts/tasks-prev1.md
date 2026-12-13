# T-001 · Architecture contracts tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-1)

Parent item: **T-001**. Start after: None. Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-001/T1 | Architect | K1 | Parent prerequisites | Map the three NestJS processes, shared TypeORM schema, Caddy ingress and persistent volumes. | Completed · ADR-0001 and architecture README |
| T-001/T2 | Architect | K2 | T-001/T1 | Define hostname membership, site-wide versions, per-host availability and history transactions. | Completed · ADR-0002 and ADR-0006 |
| T-001/T3 | Architect | K3 | T-001/T2 | Resolve upload transport, approval binding and platform TLS with the PO and record the ADRs. | Completed · ADR-0007 and ADR-0008 |
| T-001/T4 | Architect | K1–K3 | T-001/T1, T-001/T2, T-001/T3 | Freeze the architecture document revision and map each decision and open question to its owning feature. | Completed · Architect froze 84de69a4bb0923f1f5a15dc0a37dd6ec4de92beb, 169 links and 8 ADR index entries checked |
| T-001/T5 | Tester | K1–K4 | T-001/T4 | Walk one successful upload and one changed-content approval through the contracts. | Completed · [Tester report](test-84de69a.md) |
| T-001/T6 | Reviewer | K1–K4 | T-001/T4 | Review the contracts for consistency with the product brief and include the Architect's assessment of the fixed revision. | Completed · [Reviewer and Architect assessment](review-84de69a.md) |
| T-001/T7 | Product Owner | K1–K4 | T-001/T5, T-001/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Completed · [PO acceptance](teslim-kaydi.md) |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

2026-12-04 · Delivery cleanup. [PR 17](https://github.com/yildizib/codomain/pull/17) merged to develop at c049e106. The Developer verified the acceptance records survived and removed .worktrees/t-001 and the local and remote chore/architecture-contracts-15 branches.
