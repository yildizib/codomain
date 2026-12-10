# F-013 · Live quota configuration tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-013**. Start after: [F-003](../F-003-platform-subdomains/plan.md), [F-012](../F-012-account-and-domain-administration/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-013/T0 | f013_mimar | K1–K4 | Parent prerequisites | Architect and PO accepted [ADR-0014](../../architecture/adr/0014-live-quota-configuration.md). | Tamamlandı |
| F-013/T1 | f013_developer | K1 | F-013/T0 | Populated migration, authorized save, audit/no-op and rollback tests passed in `.worktrees/f-013`, branch `codex/feature/live-quota-44`. | Tamamlandı |
| F-013/T2 | f013_developer | K2 | F-013/T1 | Two real Web/MCP listeners disconnected, displayed unavailable, and reloaded the committed latest value. | Tamamlandı |
| F-013/T3 | f013_developer | K3 | F-013/T2 | Actual save and allocation lock ordering, disconnected denial at zero and concurrent final slot passed. | Tamamlandı |
| F-013/T4 | f013_developer | K1–K4 | F-013/T1, F-013/T2, F-013/T3 | Build, lint, format, 35 package passes and 156/167 changed executable line mapping passed. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-013/T6 | f013_reviewer | K1–K4 | F-013/T4 | Review the exact candidate with Architect assessment. | Sürüyor |
| F-013/T5 | Tester | K1–K4 | F-013/T6 | Independently verify non-destructive reduction, actual listener reconnect, allocation and audit concurrency. | Bekliyor |
| F-013/T8 | Developer | K1–K4 | F-013/T5 | Verify mandatory CI for exact candidate or why inapplicable. | Bekliyor |
| F-013/T7 | Product Owner | K1–K4 | F-013/T8 | Decide acceptance from exact independent role evidence. | Bekliyor |
| F-013/T9 | Developer | K1–K4 | F-013/T7 | Integrate accepted candidate and record [issue #44](https://github.com/yildizib/codomain/issues/44) closure and scoped cleanup. | Bekliyor |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
