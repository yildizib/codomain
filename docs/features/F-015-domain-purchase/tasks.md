# F-015 · Domain purchase tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-4)

Parent item: **F-015**. Start after: [F-014](../F-014-connect-existing-domains/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-015/T0 | f014_mimar | K1–K4 | Parent prerequisites | Accepted [ADR-0016](../../architecture/adr/0016-durable-domain-purchase-and-reconciliation.md); issue #48, `.worktrees/f-015`, `codex/feature/domain-purchase-48`. | Tamamlandı |
| F-015/T1 | f014_developer | K1 | F-015/T0 | Dashboard/MCP, quote authorization, replay, competing reservation and account/entitlement rechecks local PASS; included in integrated candidate gate. | Tamamlandı |
| F-015/T2 | f014_developer | K2 | F-015/T1 | Single purchase POST, lost response/reclaim, changed-price rejection and stale lease/eligibility before dispatch checked locally; final full package pending. | Tamamlandı |
| F-015/T3 | f014_developer | K3 | F-015/T2 | Developer correction verified: absent zone retryable, true conflict preserved, same one purchase/domain and DNS write after provisioning. | Tamamlandı |
| F-015/T4 | f014_developer | K1–K4 | F-015/T1, F-015/T2, F-015/T3 | Corrected candidate full 37 PASS / 1 opt-in skip, target 7 PASS, build/lint/format and reported 754/792 (95.20%) changed runtime coverage; source frozen. | Tamamlandı |
| F-015/T6 | f014_reviewer | K1–K4 | F-015/T4 | PASS on exact `e274bcc1`; independently reproduced 754/792 (95.20%) and Architect ADR-0016 compatible. | Tamamlandı |
| F-015/T5 | f014_tester | K1–K4 | F-015/T6 | Independent K1–K4 local synthetic PASS on exact `e274bcc1`: actual channel confirmations, restart/reconciliation, failed provider no repeat, delayed zone and actual existing publication preserved. | Tamamlandı |
| F-015/T8 | f014_developer | K1–K4 | F-015/T5 | No mandatory application CI; exact tree has no tracked app workflow and live develop protection false/rules empty, Pages only. | Tamamlandı |
| F-015/T7 | Product Owner | K1–K4 | F-015/T8 | [Accept local scope on exact e274bcc1](https://github.com/yildizib/codomain/issues/48#issuecomment-7585896206); real operating gate remains distinct. | Tamamlandı |
| F-015/T9 | f014_developer | K1–K4 | F-015/T7 | [PR #50](https://github.com/yildizib/codomain/pull/50) integrated at `824ac89f` with delivery tree identical to `b204de3`; [#48 closure and scoped cleanup verified](https://github.com/yildizib/codomain/issues/48#issuecomment-7586003433). #49 remains open. | Tamamlandı |
| F-015/T10 | Product Owner | K1–K4 | F-015/T9 | [Operating gate #49](https://github.com/yildizib/codomain/issues/49): authorized registrar account/config and credentialed sandbox verification, production enablement and real purchase/DNS evidence with separate authorization. Loopback-only code cannot perform them. | Engelli |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

- F-015/T3, T4 and T6 · Exact `a2e7a46` Architect found empty successful DNS zone list treated as terminal Conflict, preventing recovery from normal provisioning delay. Valid zero zones should stay retryable, genuine mismatch/multiple/record conflicts remain conflicts. Also verify official registrant.name location against fixture and adapter shape, correct only documented mismatch. [Issue finding](https://github.com/yildizib/codomain/issues/48#issuecomment-7585706401).

- Registrant schema concern withdrawn after independent comparison of official request schema and guide: `contacts.registrant.postal_info.name` is the documented field; the existing serialized payload had that shape. [Architect clarification](https://github.com/yildizib/codomain/issues/48#issuecomment-7585736853). DNS recoverability remains open until corrected candidate verification.

- Original DNS recoverability finding verified closed on `e274bcc1aa70fe4edb1ce54e2e694821fb6b899a` by Reviewer, Architect and independent Tester. [Verified closure](https://github.com/yildizib/codomain/issues/48#issuecomment-7585877903).
