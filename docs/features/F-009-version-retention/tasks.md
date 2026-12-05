# F-009 · Version retention tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-2)

Parent item: **F-009**. Start after: [F-007](../F-007-site-status-and-history/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-009/T1 | f009_mimar | K1 | F-007 and F-008 integrated | Product Owner accepted the rule recorded in the [plan](plan.md#architecture-and-sequencing) and [ADR-0010](../../architecture/adr/0010-site-version-retention.md). | Tamamlandı |
| F-009/T2 | f009_developer | K2 | F-009/T1 | Dashboard and MCP role checks, selected deletion refusal and repeated eligible deletion passed. Branch `codex/feature/version-retention-36`, worktree `.worktrees/f-009`. | Tamamlandı |
| F-009/T3 | f009_developer | K3 | F-009/T2 | Independent connection verified exact equality of version IDs, removal metadata, selections, publication states, approvals and audit records across a forced pruning error. | Tamamlandı |
| F-009/T4 | f009_developer | K1–K4 | F-009/T1, F-009/T2, F-009/T3 | Build, lint, format, both ordinary and c8 regression runs with 28 passes, and 155/155 changed-line mapping passed. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-009/T6 | f009_reviewer | K1–K4 | F-009/T4 | Re-review the strengthened assertions on the exact candidate with the Architect's assessment. | Sürüyor |
| F-009/T5 | Tester | K1–K4 | F-009/T6 | Independently exercise the 50-to-51 boundary, access, protected deletion, rollback and persisted/live state. | Bekliyor |
| F-009/T8 | Developer | K1–K4 | F-009/T5 | Record mandatory CI on the tested candidate, or why CI is inapplicable. | Bekliyor |
| F-009/T7 | Product Owner | K1–K4 | F-009/T8 | Decide acceptance using the exact tested candidate and record criterion outcomes and reports. | Bekliyor |
| F-009/T9 | Developer | K1–K4 | F-009/T7 | Integrate the accepted source, close [issue #36](https://github.com/yildizib/codomain/issues/36) and record task branch and worktree cleanup. | Bekliyor |

## Reopened tasks

- F-009/T3, T4 and T6 · `ba7f5f4` allowed incomplete immutable removal records under PostgreSQL CHECK semantics. The review also required boundary, pin release, lock-time expiry, rollback-triggered pruning and rollback on a pruning fault. The revised constraint and PostgreSQL regressions passed Developer verification. Re-review is in progress. [Evidence](teslim-kaydi.md#developer-evidence).
- F-009/T3, T4 and T6 · On `a48d9cd`, review confirmed the constraint and focused lifecycle coverage. The remaining publication fault assertion checked the retained count. Developer verification of the replacement passed exact version and removal metadata equality and unchanged publication, approval and audit state. Re-review is in progress.
