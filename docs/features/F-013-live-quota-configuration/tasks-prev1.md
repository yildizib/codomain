# F-013 · Live quota configuration tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-3)

Parent item: **F-013**. Start after: [F-003](../F-003-platform-subdomains/plan-prev1.md), [F-012](../F-012-account-and-domain-administration/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-013/T0 | f013_mimar | K1–K4 | Parent prerequisites | Architect and PO accepted [ADR-0014](../../architecture/adr/0014-live-quota-configuration.md). | Completed |
| F-013/T1 | f013_developer | K1 | F-013/T0 | Populated migration, authorized save, audit/no-op and rollback tests passed in `.worktrees/f-013`, branch `codex/feature/live-quota-44`. | Completed |
| F-013/T2 | f013_developer | K2 | F-013/T1 | Corrected generation-coordinated refresh, startup notification, old pending generation and actual PostgreSQL read failure/recovery passed. | Completed |
| F-013/T3 | f013_developer | K3–K4 | F-013/T2 | Actual Web/MCP reconnect and new-limit final-slot race passed; only one allocation succeeded. | Completed |
| F-013/T4 | f013_developer | K1–K4 | F-013/T1, F-013/T2, F-013/T3 | Corrected build, lint, format, 35 package passes and 175/183 cumulative changed-line mapping passed. [Evidence](teslim-kaydi.md#developer-evidence). | Completed |
| F-013/T6 | f013_reviewer | K1–K4 | F-013/T4 | Exact `dcb47797` Reviewer and Architect PASS under ADR-0014. [Evidence](https://github.com/yildizib/codomain/issues/44#issuecomment-7584683810). | Completed |
| F-013/T5 | f013_tester | K1–K4 | F-013/T6 | Independent full package and targeted supplemental K1–K4 PASS on `dcb47797`. [Evidence](https://github.com/yildizib/codomain/issues/44#issuecomment-7584683810). | Completed |
| F-013/T8 | Product Owner | K1–K4 | F-013/T5 | Inapplicable: no tracked application workflow or required develop rule. | Completed |
| F-013/T7 | Product Owner | K1–K4 | F-013/T8 | Accepted tested source `dcb47797` based on all exact K1–K4 PASS. [Acceptance](https://github.com/yildizib/codomain/issues/44#issuecomment-7584683810). | Completed |
| F-013/T9 | f013_developer | K1–K4 | F-013/T7 | [PR #45](https://github.com/yildizib/codomain/pull/45) merged at `9bf23172`. [Verified issue closure and scoped cleanup](https://github.com/yildizib/codomain/issues/44#issuecomment-7584793760). | Completed |

## Reopened tasks

- F-013/T2, T3, T4 and T6 · On `3201069`, Reviewer lacked combined real changed-limit race and refresh-read failure recovery proof. [Original finding](https://github.com/yildizib/codomain/issues/44#issuecomment-7584520819). Exact `dcb47797` review and independent test passed; [verified closure](https://github.com/yildizib/codomain/issues/44#issuecomment-7584674569).
- F-013/T2, T4 and T6 · On `3201069`, Architect found cache startup and reconnect refresh-generation interference. [Original finding](https://github.com/yildizib/codomain/issues/44#issuecomment-7584536734). Corrected generation-specific refresh and deterministic tests passed on `dcb47797` by both review and independent verification; [verified closure](https://github.com/yildizib/codomain/issues/44#issuecomment-7584674569).
