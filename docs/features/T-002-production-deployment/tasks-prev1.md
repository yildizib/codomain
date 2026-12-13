# T-002 · Production deployment tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-1)

Parent item: **T-002**. Start after: [T-001](../T-001-architecture-contracts/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-002/T1 | Developer | K1 | Parent prerequisites | Build one versioned image with separate Web, MCP and Worker entry points and one migration job. | Completed · 86e5650 · [behavioral evidence](test-86e5650-rerun.md) |
| T-002/T2 | Developer | K2 | T-002/T1 | Provision fixed external volumes, scoped mounts, private networks and Caddy-only ingress. | Completed · 86e5650 · [behavioral evidence](test-86e5650-rerun.md) |
| T-002/T3 | Developer | K3 | T-002/T2 | Implement clean installation and pinned upgrades with readiness, volume checks and migration gating. | Completed · 86e5650 · [behavioral evidence](test-86e5650-rerun.md) |
| T-002/T4 | Developer | K1–K3 | T-002/T1, T-002/T2, T-002/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Completed · 86e5650 · [integration record](teslim-kaydi.md) |
| T-002/T5 | Tester | K1–K4 | T-002/T4 | Recreate the stack against seeded storage and show a missing volume or failed migration stops rollout. | Completed · 86e5650 · [behavioral evidence](test-86e5650-rerun.md) |
| T-002/T6 | Reviewer | K1–K4 | T-002/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Completed · 86e5650 · [independent review](review-86e5650.md) |
| T-002/T7 | Product Owner | K1–K4 | T-002/T5, T-002/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Completed · 86e5650 · [PO acceptance](teslim-kaydi.md) |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

T-002/T2, T4 · 591019f · Reopened after the Tester reached ClamAV from Web and Caddy. Reviewer confirmed the egress isolation defect and missing changed-line coverage. Closed on 86e5650 after independent Web/Caddy denial, Worker PONG and changed-line coverage verification.

2026-12-04 · Delivery cleanup. [PR 19](https://github.com/yildizib/codomain/pull/19) merged to develop at dd5cc9a4. The Developer verified the acceptance records survived and removed .worktrees/t-002 and the local and remote feature/production-stack-18 branches.
