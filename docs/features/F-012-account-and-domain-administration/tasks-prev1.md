# F-012 · Account and domain administration tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-3)

Parent item: **F-012**. Start after: [F-003](../F-003-platform-subdomains/plan-prev1.md), [F-009](../F-009-version-retention/plan-prev1.md), [F-010](../F-010-account-recovery-and-permissions/plan-prev1.md), [F-011](../F-011-customer-activity-history/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-012/T0 | f012_mimar | K1–K4 | Parent prerequisites | Architect and PO accepted [ADR-0013](../../architecture/adr/0013-account-domain-administration.md). | Completed |
| F-012/T1 | f012_developer | K1 | F-012/T0 | Populated migration, counts, precise byte totals and retained/deduplicated contents passed developer fixtures. Worktree `.worktrees/f-012`, branch `codex/feature/account-domain-administration-42`. | Completed |
| F-012/T2 | f012_developer | K2 | F-012/T1 | Admin controls, role/session checks, origin and actor/history passed local dashboard fixtures. | Completed |
| F-012/T3 | f012_developer | K3 | F-012/T2 | Corrected domain-change typed observations, owned replay references and denial omission. Actual dashboard/MCP, no duplicate transition and observation failure isolation passed developer tests. | Completed |
| F-012/T4 | f012_developer | K1–K4 | F-012/T1, F-012/T2, F-012/T3 | Corrected build, lint, format, 34 sequential passes and 251/253 combined changed executable lines passed. [Developer evidence](teslim-kaydi.md#developer-evidence). | Completed |
| F-012/T6 | f012_reviewer | K1–K4 | F-012/T4 | Exact `8b9e952` Reviewer and Architect PASS, ADR-0012/0013. [Evidence](https://github.com/yildizib/codomain/issues/42#issuecomment-7584176862). | Completed |
| F-012/T5 | f012_tester | K1–K4 | F-012/T6 | Independent package and supplemental Tester K1–K4 PASS on `8b9e952`. [Evidence](https://github.com/yildizib/codomain/issues/42#issuecomment-7584176862). | Completed |
| F-012/T8 | Product Owner | K1–K4 | F-012/T5 | Inapplicable, no tracked application workflow or required develop rule. | Completed |
| F-012/T7 | Product Owner | K1–K4 | F-012/T8 | Accepted exact `8b9e952` as meeting the intended product, all K1–K4 PASS. [Acceptance](https://github.com/yildizib/codomain/issues/42#issuecomment-7584176862). | Completed |
| F-012/T9 | f012_developer | K1–K4 | F-012/T7 | [PR #43](https://github.com/yildizib/codomain/pull/43) merged at `f0c39e45`; issue #42 closed, matching worktree and refs removed after archiving. [Verified closure](https://github.com/yildizib/codomain/issues/42#issuecomment-7584260957). | Completed |

## Reopened tasks

- F-012/T3, T4 and T6 · On `53013d2`, Architect found known authenticated domain-change replays and denials missing typed activity outcomes required by ADR-0012. [Issue finding](https://github.com/yildizib/codomain/issues/42#issuecomment-7583936057). Corrected candidate `8b9e952` passed exact review and independent regression for scoped replay, absent foreign target, singular canonical transition and preserved response on observation failure. [Verified closure](https://github.com/yildizib/codomain/issues/42#issuecomment-7584165835).
