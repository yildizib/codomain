# F-014 · Connect existing domains tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-4)

Parent item: **F-014**. Start after: [F-003](../F-003-platform-subdomains/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-014/T0 | f014_mimar | K1–K4 | Parent prerequisites | Architect and Product Owner accepted [ADR-0015](../../architecture/adr/0015-existing-custom-domain-proof-and-pending-attachment.md). | Tamamlandı |
| F-014/T1 | f014_developer | K1 | F-014/T0 | Populated migration, entitlement, owned request and actual dashboard/MCP checks passed in `.worktrees/f-014`, branch `codex/feature/connect-existing-domains-46`. | Tamamlandı |
| F-014/T2 | f014_developer | K2 | F-014/T1 | Synthetic exact DNS proof, missing configuration and configured routing instructions passed. | Tamamlandı |
| F-014/T3 | f014_developer | K3 | F-014/T2 | Concurrent proof/reservation, Pending attachment, activation guard and real existing live HTTP/approval snapshot passed. | Tamamlandı |
| F-014/T4 | f014_developer | K1–K4 | F-014/T1, F-014/T2, F-014/T3 | Build, lint, format, 36 sequential tests and changed executable line mapping 91/112 passed. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-014/T6 | f014_reviewer | K1–K4 | F-014/T4 | Verify exact candidate with Architect assessment. | Sürüyor |
| F-014/T5 | Tester | K1–K4 | F-014/T6 | Independently verify synthetic correct/missing DNS, ownership and retained live publication. | Bekliyor |
| F-014/T8 | Developer | K1–K4 | F-014/T5 | Verify mandatory CI or why inapplicable. | Bekliyor |
| F-014/T7 | Product Owner | K1–K4 | F-014/T8 | Decide final acceptance from exact independent evidence. | Bekliyor |
| F-014/T9 | Developer | K1–K4 | F-014/T7 | Integrate accepted candidate and record [issue #46](https://github.com/yildizib/codomain/issues/46) closure and scoped cleanup. | Bekliyor |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
