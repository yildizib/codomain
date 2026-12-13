# F-009 · Version retention tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-2)

Parent item: **F-009**. Start after: [F-007](../F-007-site-status-and-history/plan-prev1.md), [F-008](../F-008-updates-rollback-and-offline-control/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-009/T1 | f009_mimar | K1 | F-007 and F-008 integrated | Product Owner accepted the rule recorded in the [plan](plan-prev1.md#architecture-and-sequencing) and [ADR-0010](../../architecture/adr/0010-site-version-retention.md). | Completed |
| F-009/T2 | f009_developer | K2 | F-009/T1 | Dashboard and MCP role checks, selected deletion refusal and repeated eligible deletion passed. Branch `codex/feature/version-retention-36`, worktree `.worktrees/f-009`. | Completed |
| F-009/T3 | f009_developer | K3 | F-009/T2 | Independent connection verified exact equality of version IDs, removal metadata, selections, publication states, approvals and audit records across a forced pruning error. | Completed |
| F-009/T4 | f009_developer | K1–K4 | F-009/T1, F-009/T2, F-009/T3 | Build, lint, format, both ordinary and c8 regression runs with 28 passes, and 155/155 changed-line mapping passed. [Developer evidence](teslim-kaydi.md#developer-evidence). | Completed |
| F-009/T6 | f009_reviewer | K1–K4 | F-009/T4 | The Reviewer and Architect cleared `3d33f0f` against ADR-0010. [Acceptance](teslim-kaydi.md#final-acceptance). | Completed |
| F-009/T5 | f009_tester | K1–K4 | F-009/T6 | Independent test passed the boundary, owner rules, issued preview preservation, selected guard with both hosts offline, and distinct bytes after a pruning rollback and retry. [Acceptance](teslim-kaydi.md#final-acceptance). | Completed |
| F-009/T8 | Product Owner | K1–K4 | F-009/T5 | No application workflow or required rule for develop applied. | Completed |
| F-009/T7 | Product Owner | K1–K4 | F-009/T8 | Accepted `3d33f0f` after exact same-source review and K1–K4 PASS. [Acceptance](teslim-kaydi.md#final-acceptance). | Completed |
| F-009/T9 | f009_developer | K1–K4 | F-009/T7 | Integrate the accepted source, close [issue #36](https://github.com/yildizib/codomain/issues/36) and record task branch and worktree cleanup there. | Completed · [closure evidence](https://github.com/yildizib/codomain/issues/36#issuecomment-7434085662) |

## Reopened tasks

- F-009/T3, T4 and T6 · `ba7f5f4` allowed incomplete immutable removal records under PostgreSQL CHECK semantics. The review also required boundary, pin release, lock-time expiry and pruning atomicity coverage. The revised constraint and PostgreSQL regressions passed on the accepted source `3d33f0f`. [Evidence](teslim-kaydi.md#developer-evidence).
- F-009/T3, T4 and T6 · On `a48d9cd`, the publication fault assertion checked the retained count. Exact version and removal metadata equality, unchanged publication, approval and audit state, and independently checked live bytes passed on `3d33f0f`. [Acceptance](teslim-kaydi.md#final-acceptance).
