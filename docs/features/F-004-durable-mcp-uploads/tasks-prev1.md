# F-004 · Durable MCP uploads tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-1)

Parent item: **F-004**. Start after: [F-002](../F-002-mcp-credentials/plan-prev1.md), [F-003](../F-003-platform-subdomains/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-004/T1 | Storage Developer · feature/quarantine-storage-24 · .worktrees/f-004-storage | K1 | Parent prerequisites | Authorize the target site and persist transferred bytes in private quarantine. | Completed · d667b48 · [acceptance evidence](teslim-kaydi.md) |
| F-004/T2 | Integration Developer · feature/durable-uploads-24 · .worktrees/f-004 | K2 | F-004/T1 | Finalize a durable upload and insert its operation and Worker job together. | Completed · d667b48 · [acceptance evidence](teslim-kaydi.md) |
| F-004/T3 | Integration Developer · feature/durable-uploads-24 · .worktrees/f-004 | K3 | F-004/T2 | Handle repeated and conflicting request keys including retry on another instance. | Completed · d667b48 · [acceptance evidence](teslim-kaydi.md) |
| F-004/T4 | Developer | K1–K3 | F-004/T1, F-004/T2, F-004/T3, F-004/T8 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Completed · d667b48 · [acceptance evidence](teslim-kaydi.md) |
| F-004/T5 | Tester | K1–K4 | F-004/T4 | Restart with accepted work pending and verify one operation, one job and matching bytes. | Completed · d667b48 · [acceptance evidence](teslim-kaydi.md) |
| F-004/T6 | Reviewer | K1–K4 | F-004/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Completed · d667b48 · [acceptance evidence](teslim-kaydi.md) |
| F-004/T7 | Product Owner | K1–K4 | F-004/T5, F-004/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Completed · d667b48 · [acceptance evidence](teslim-kaydi.md) |
| F-004/T8 | Channel Developer · feature/upload-channels-24 · .worktrees/f-004-channels | K1–K4 | Approved transfer and storage contract | MCP controls, authenticated HTTPS transfer and Codex client evidence. | Completed · d667b48 · [acceptance evidence](teslim-kaydi.md) |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

2026-12-04 · User paused all execution. See [current handoff](teslim-kaydi.md#current-handoff) before resuming.

2026-12-05 · [PR 25](https://github.com/yildizib/codomain/pull/25) merged to develop at 5e18a27; issue 24 closed. Integration and storage worktrees and branches removed. The dirty channel worktree and branch were preserved after automatic approval review rejected reverting modified and removing untracked sources.
