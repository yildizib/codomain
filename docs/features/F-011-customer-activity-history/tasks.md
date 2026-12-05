# F-011 · Customer activity history tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-011**. Start after: [T-002](../T-002-production-deployment/plan.md), [F-002](../F-002-mcp-credentials/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md). Use a real deletion from [F-009](../F-009-version-retention/tasks.md) in the history check. Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-011/T0 | f011_mimar | K1–K4 | Parent prerequisites | Product Owner accepted typed history and observation design in [ADR-0012](../../architecture/adr/0012-account-private-activity-history.md). | Tamamlandı |
| F-011/T1 | f011_developer | K1 | F-011/T0 | Additive activity migration retained existing rows. Scoped projection showed state/removal history and omitted legacy denied targets. Branch `codex/feature/customer-activity-40`, worktree `.worktrees/f-011`. | Tamamlandı |
| F-011/T2 | f011_developer | K2 | F-011/T1 | Actual MCP publish, rollback and failed apply show correct source and action. Proved resource labels passed; denied attempts retain no target ID. | Tamamlandı |
| F-011/T3 | f011_developer | K3 | F-011/T2 | Active and inactive owned reads, no-store, cursor isolation, ordering ties and exclusion of secrets passed. | Tamamlandı |
| F-011/T4 | f011_developer | K1–K4 | F-011/T1, F-011/T2, F-011/T3 | Corrected build, lint and format passed. Bounded package suite passed 33 cases and mapped 416/441 changed executable lines. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-011/T6 | f011_reviewer | K1–K4 | F-011/T4 | Re-review corrected source, action and resource attribution with the Architect. | Sürüyor |
| F-011/T5 | Tester | K1–K4 | F-011/T6 | Independently verify ownership, activity outcomes, rollback and actual deletion, and exclusion of sensitive values. | Bekliyor |
| F-011/T8 | Developer | K1–K4 | F-011/T5 | Record defined mandatory CI for the exact candidate or why it is inapplicable. | Bekliyor |
| F-011/T7 | Product Owner | K1–K4 | F-011/T8 | Decide acceptance using the exact candidate and independent role evidence. | Bekliyor |
| F-011/T9 | Developer | K1–K4 | F-011/T7 | Integrate the accepted candidate, close [issue #40](https://github.com/yildizib/codomain/issues/40) and record scoped cleanup. | Bekliyor |

## Reopened tasks

- F-011/T2, T4 and T6 · On `c28a180`, the definitive failure of an authenticated MCP publication was labeled as a worker action. The Developer corrected source and action labels and proved owned resource associations in an actual MCP fixture. Re-review is in progress.
