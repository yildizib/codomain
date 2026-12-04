# T-002 · Production deployment tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **T-002**. Start after: [T-001](../T-001-architecture-contracts/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-002/T1 | Developer | K1 | Parent prerequisites | Build one versioned image with separate Web, MCP and Worker entry points and one migration job. | Sürüyor · Developer · feature/production-stack-18 · .worktrees/t-002 |
| T-002/T2 | Developer | K2 | T-002/T1 | Provision fixed external volumes, scoped mounts, private networks and Caddy-only ingress. | Pending |
| T-002/T3 | Developer | K3 | T-002/T2 | Implement clean installation and pinned upgrades with readiness, volume checks and migration gating. | Pending |
| T-002/T4 | Developer | K1–K3 | T-002/T1, T-002/T2, T-002/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| T-002/T5 | Tester | K1–K4 | T-002/T4 | Recreate the stack against seeded storage and show a missing volume or failed migration stops rollout. | Pending |
| T-002/T6 | Reviewer | K1–K4 | T-002/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| T-002/T7 | Product Owner | K1–K4 | T-002/T5, T-002/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
