# F-003 · Platform subdomains tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-1)

Parent item: **F-003**. Start after: [F-001](../F-001-account-registration/plan-prev1.md), [F-002](../F-002-mcp-credentials/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-003/T1 | Allocator Developer · feature/platform-subdomains-22 · .worktrees/f-003 | K1 | Parent prerequisites | Store unique full hostnames and associate them with the owning site and account. | Completed · 06105cd · [verified behavior](test-06105cd.md) |
| F-003/T2 | Allocator Developer · feature/platform-subdomains-22 · .worktrees/f-003 | K2 | F-003/T1 | Allocate against the account allowance transactionally across competing requests. | Completed · 06105cd · [verified behavior](test-06105cd.md) |
| F-003/T3 | Channel Developer · feature/subdomain-channels-22 · .worktrees/f-003-channels | K3 | Approved allocator contract | Expose name choice, generated suggestions and availability through dashboard and MCP. | Completed · 06105cd · [verified behavior](test-06105cd.md) |
| F-003/T4 | Developer | K1–K3 | F-003/T1, F-003/T2, F-003/T3, F-003/T8 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Completed · 06105cd · [verified behavior](test-06105cd.md) |
| F-003/T5 | Tester | K1–K4 | F-003/T4 | Race allocation across channels for one remaining slot and for the same hostname. | Completed · 06105cd · [verified behavior](test-06105cd.md) |
| F-003/T6 | Reviewer | K1–K4 | F-003/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Completed · 06105cd · [review](review-06105cd.md) |
| F-003/T7 | Product Owner | K1–K4 | F-003/T5, F-003/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Completed · 06105cd · [PO acceptance](teslim-kaydi.md) |
| F-003/T8 | TLS Developer · feature/platform-tls-22 · .worktrees/f-003-tls | K1, K4 · ADR-0008 | Approved schema contract | Verify private eligibility lookup, per-host TLS and denial for unavailable domains. | Completed · 06105cd · [verified behavior](test-06105cd.md) |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

F-003/T3 · 020f5ee · Reopened after the Tester submitted an owned site and the dashboard created another site. See the [review](review-020f5ee.md). Closed on 06105cd. The independent test verified selected-site reuse, default creation, owner isolation and rollback.

2026-12-04 · [PR 23](https://github.com/yildizib/codomain/pull/23) squash-merged at 9ce08ad (accepted candidate 06105cd); issue 22 closed. The Developer removed all three issue-local branches and worktrees, deleted the sole remote issue branch and verified the other two were local only.
