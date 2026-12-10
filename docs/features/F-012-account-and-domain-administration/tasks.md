# F-012 · Account and domain administration tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-012**. Start after: [F-003](../F-003-platform-subdomains/plan.md), [F-009](../F-009-version-retention/plan.md), [F-010](../F-010-account-recovery-and-permissions/plan.md), [F-011](../F-011-customer-activity-history/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-012/T0 | f012_mimar | K1–K4 | Parent prerequisites | Architect and PO accepted [ADR-0013](../../architecture/adr/0013-account-domain-administration.md). | Tamamlandı |
| F-012/T1 | f012_developer | K1 | F-012/T0 | Populated migration, counts, precise byte totals and retained/deduplicated contents passed developer fixtures. Worktree `.worktrees/f-012`, branch `codex/feature/account-domain-administration-42`. | Tamamlandı |
| F-012/T2 | f012_developer | K2 | F-012/T1 | Admin controls, role/session checks, origin and actor/history passed local dashboard fixtures. | Tamamlandı |
| F-012/T3 | f012_developer | K3 | F-012/T2 | Corrected domain-change typed observations, owned replay references and denial omission. Actual dashboard/MCP, no duplicate transition and observation failure isolation passed developer tests. | Tamamlandı |
| F-012/T4 | f012_developer | K1–K4 | F-012/T1, F-012/T2, F-012/T3 | Corrected build, lint, format, 34 sequential passes and 251/253 combined changed executable lines passed. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-012/T6 | f012_reviewer | K1–K4 | F-012/T4 | Re-review corrected domain action activity against ADR-0012 and ADR-0013. | Sürüyor |
| F-012/T5 | Tester | K1–K4 | F-012/T6 | Independently verify accounting, authorization, transitions, retained history and live sibling behavior. | Bekliyor |
| F-012/T8 | Developer | K1–K4 | F-012/T5 | Record mandatory CI for the exact candidate or why CI is inapplicable. | Bekliyor |
| F-012/T7 | Product Owner | K1–K4 | F-012/T8 | Decide final acceptance from the exact role evidence. | Bekliyor |
| F-012/T9 | Developer | K1–K4 | F-012/T7 | Integrate accepted candidate and record issue #42 closure and scoped cleanup. | Bekliyor |

## Reopened tasks

- F-012/T3, T4 and T6 · On `53013d2`, Architect found known authenticated domain-change replays and denials missing typed activity outcomes required by ADR-0012. Correct with owned resource on replay, no foreign target on denial and no duplicate transition. [Issue finding](https://github.com/yildizib/codomain/issues/42#issuecomment-7583936057).
