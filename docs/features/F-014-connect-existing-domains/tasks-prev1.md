# F-014 · Connect existing domains tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-4)

Parent item: **F-014**. Start after: [F-003](../F-003-platform-subdomains/plan-prev1.md), [F-008](../F-008-updates-rollback-and-offline-control/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-014/T0 | f014_mimar | K1–K4 | Parent prerequisites | Architect and Product Owner accepted [ADR-0015](../../architecture/adr/0015-existing-custom-domain-proof-and-pending-attachment.md). | Completed |
| F-014/T1 | f014_developer | K1 | F-014/T0 | Populated migration, entitlement, owned request and actual dashboard/MCP checks passed in `.worktrees/f-014`, branch `codex/feature/connect-existing-domains-46`. | Completed |
| F-014/T2 | f014_developer | K2 | F-014/T1 | Synthetic exact DNS proof, missing configuration and configured routing instructions passed. | Completed |
| F-014/T3 | f014_developer | K3 | F-014/T2 | Concurrent proof/reservation, Pending attachment, activation guard and real existing live HTTP/approval snapshot passed. | Completed |
| F-014/T4 | f014_developer | K1–K4 | F-014/T1, F-014/T2, F-014/T3 | Corrected reproducible runtime-only changed-line mapping on unchanged `a92979c`: 250/286 (87.41%), independently confirmed. | Completed |
| F-014/T6 | f014_reviewer | K1–K4 | F-014/T4 | Reviewed 250/286 (87.41%), no missing files; exact commit Architect ADR-0015 assessment compatible, no blocking code finding. | Completed |
| F-014/T5 | f014_tester | K1–K4 | F-014/T6 | K1–K4 PASS on exact `a92979c`; independently designed local synthetic DNS, separate PG reads and retained real local platform HTTP evidence. | Completed |
| F-014/T8 | f014_developer | K1–K4 | F-014/T5 | Required application CI not applicable: exact source has no tracked application workflow; live develop protection false, branch rules empty, Pages workflows only. | Completed |
| F-014/T7 | Product Owner | K1–K4 | F-014/T8 | [Accepted](https://github.com/yildizib/codomain/issues/46#issuecomment-7585212850) exact tested source `a92979c`, all local criteria PASS. | Completed |
| F-014/T9 | f014_developer | K1–K4 | F-014/T7 | [PR #47](https://github.com/yildizib/codomain/pull/47) merged at `1453e53b`, accepted delivery tree identical to `c2c4c0a`; [issue #46 closure and scoped cleanup](https://github.com/yildizib/codomain/issues/46#issuecomment-7585279782) verified. | Completed |

## Reopened tasks

- F-014/T4 and T6 · On `a92979c`, Reviewer rejected the 91/112 coverage mapping because it counts only selected AST start lines and silently omits unrepresented files. Provide reproducible complete changed executable-line numerator/denominator and reach the required threshold. Exact source/test outcomes remain recorded. [Open issue finding](https://github.com/yildizib/codomain/issues/46#issuecomment-7585110758).
- F-014/T4 and T6 · On the same candidate, the revised 277/315 mapping still includes type-only declarations; exclude non-runtime lines with a reproducible explanation before review closes. [Additional finding](https://github.com/yildizib/codomain/issues/46#issuecomment-7585147447).
- F-014/T5 · Initial candidate `a92979c` local functional checks passed but independent acceptance remains UNKNOWN: harness derived from repository test, some database reads grouped, correct DNS through user channels not independently exercised. Complete independently designed focused evidence. [Tester checkpoint](https://github.com/yildizib/codomain/issues/46#issuecomment-7585191793).

All reopened findings verified closed on unchanged `a92979c`: [Reviewer coverage findings](https://github.com/yildizib/codomain/issues/46#issuecomment-7585203660) and [Tester independence checkpoint](https://github.com/yildizib/codomain/issues/46#issuecomment-7585209879).
