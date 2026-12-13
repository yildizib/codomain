# F-002 · MCP credentials tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-1)

Parent item: **F-002**. Start after: [F-001](../F-001-account-registration/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-002/T1 | Developer | K1 | Parent prerequisites | Issue, activate and revoke account-scoped credentials and reveal raw values only at issuance. | Completed · 41dc7d6 · [verified behavior](test-41dc7d6.md) |
| F-002/T2 | Developer | K2 | F-002/T1 | Enforce active account, valid token and target ownership on each protected request. | Completed · 41dc7d6 · [verified behavior](test-41dc7d6.md) |
| F-002/T3 | Developer | K3 | F-002/T2 | Expose token controls and Caddy connection instructions in the dashboard. | Completed · 41dc7d6 · [verified behavior](test-41dc7d6.md) |
| F-002/T4 | Developer | K1–K3 | F-002/T1, F-002/T2, F-002/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Completed · 41dc7d6 · [verified behavior](test-41dc7d6.md) |
| F-002/T5 | Tester | K1–K4 | F-002/T4 | Connect a client, revoke its token and verify subsequent calls and cross-account access are denied. | Completed · 41dc7d6 · [verified behavior](test-41dc7d6.md) |
| F-002/T6 | Reviewer | K1–K4 | F-002/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Completed · 41dc7d6 · [review](review-41dc7d6.md) |
| F-002/T7 | Product Owner | K1–K4 | F-002/T5, F-002/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Completed · 41dc7d6 · [PO acceptance](teslim-kaydi.md) |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

F-002/T2 · 102ff74 · Reopened because one SDK connection produced three connection-success events and an invalid request produced another. Verify a single successful initialization event. Closed on 41dc7d6. Independent database reads showed exactly one connection after successful initialization, ordinary calls and a rejected initialization.

2026-12-04 · [PR 21](https://github.com/yildizib/codomain/pull/21) merged into develop at fd73d28 with accepted code from 41dc7d6. Issue 20 closed. The Developer removed both feature and correction worktrees and local branches and verified the remote issue branch was removed.
