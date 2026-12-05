# F-011 · Customer activity history tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-011**. Start after: [T-002](../T-002-production-deployment/plan.md), [F-002](../F-002-mcp-credentials/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md). Use a real deletion from [F-009](../F-009-version-retention/tasks.md) in the history check. Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-011/T0 | f011_mimar | K1–K4 | Parent prerequisites | Product Owner accepted typed history and observation design in [ADR-0012](../../architecture/adr/0012-account-private-activity-history.md). | Tamamlandı |
| F-011/T1 | f011_developer | K1 | F-011/T0 | Additive activity migration retained existing rows. Scoped projection showed state/removal history and omitted legacy denied targets. Branch `codex/feature/customer-activity-40`, worktree `.worktrees/f-011`. | Tamamlandı |
| F-011/T2 | f011_developer | K2 | F-011/T1 | Authenticated MCP and dashboard outcomes passed; repeated removal returned the same result and recorded one replay with one state transition. | Tamamlandı |
| F-011/T3 | f011_developer | K3 | F-011/T2 | Active and inactive owned reads, no-store, cursor isolation, ordering ties and exclusion of secrets passed. | Tamamlandı |
| F-011/T4 | f011_developer | K1–K4 | F-011/T1, F-011/T2, F-011/T3 | Build, lint and format passed. Same package suite with local concurrency bounded passed 33 tests and mapped 388/415 changed executable lines. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-011/T6 | f011_reviewer | K1–K4 | F-011/T4 | Review the exact candidate, scope and privacy with the Architect. | Sürüyor |
| F-011/T5 | Tester | K1–K4 | F-011/T6 | Independently verify ownership, activity outcomes, rollback and actual deletion, and exclusion of sensitive values. | Bekliyor |
| F-011/T8 | Developer | K1–K4 | F-011/T5 | Record defined mandatory CI for the exact candidate or why it is inapplicable. | Bekliyor |
| F-011/T7 | Product Owner | K1–K4 | F-011/T8 | Decide acceptance using the exact candidate and independent role evidence. | Bekliyor |
| F-011/T9 | Developer | K1–K4 | F-011/T7 | Integrate the accepted candidate, close [issue #40](https://github.com/yildizib/codomain/issues/40) and record scoped cleanup. | Bekliyor |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
