# F-013 · Live quota configuration tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-013**. Start after: [F-003](../F-003-platform-subdomains/plan.md), [F-012](../F-012-account-and-domain-administration/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-013/T0 | f013_mimar | K1–K4 | Parent prerequisites | Architect and PO accepted [ADR-0014](../../architecture/adr/0014-live-quota-configuration.md). | Tamamlandı |
| F-013/T1 | f013_developer | K1 | F-013/T0 | Populated migration, authorized save, audit/no-op and rollback tests passed in `.worktrees/f-013`, branch `codex/feature/live-quota-44`. | Tamamlandı |
| F-013/T2 | f013_developer | K2 | F-013/T1 | Corrected generation-coordinated refresh, startup notification, old pending generation and actual PostgreSQL read failure/recovery passed. | Tamamlandı |
| F-013/T3 | f013_developer | K3–K4 | F-013/T2 | Actual Web/MCP reconnect and new-limit final-slot race passed; only one allocation succeeded. | Tamamlandı |
| F-013/T4 | f013_developer | K1–K4 | F-013/T1, F-013/T2, F-013/T3 | Corrected build, lint, format, 35 package passes and 175/183 cumulative changed-line mapping passed. [Evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-013/T6 | f013_reviewer | K1–K4 | F-013/T4 | Re-review corrected cache generation and combined new-limit race. | Sürüyor |
| F-013/T5 | Tester | K1–K4 | F-013/T6 | Independently verify non-destructive reduction, actual listener reconnect, allocation and audit concurrency. | Bekliyor |
| F-013/T8 | Developer | K1–K4 | F-013/T5 | Verify mandatory CI for exact candidate or why inapplicable. | Bekliyor |
| F-013/T7 | Product Owner | K1–K4 | F-013/T8 | Decide acceptance from exact independent role evidence. | Bekliyor |
| F-013/T9 | Developer | K1–K4 | F-013/T7 | Integrate accepted candidate and record [issue #44](https://github.com/yildizib/codomain/issues/44) closure and scoped cleanup. | Bekliyor |

## Reopened tasks

- F-013/T2, T3, T4 and T6 · On `3201069`, Reviewer lacked a combined changed-limit reconnect and actual Web/MCP final-slot race, and refresh read failure/unavailable/recovery evidence. [Open issue finding](https://github.com/yildizib/codomain/issues/44#issuecomment-7584520819). Add targeted proof and rerun same-candidate review.
- F-013/T2, T4 and T6 · On `3201069`, Architect found cache startup and reconnect could retire a healthy new listener when another refresh was in flight. Correct generation-specific refresh coordination and resource cleanup; verify startup notification and reconnect with pending prior refresh. [Open issue finding](https://github.com/yildizib/codomain/issues/44#issuecomment-7584536734).
