# F-015 · Domain purchase tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-4)

Parent item: **F-015**. Start after: [F-014](../F-014-connect-existing-domains/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-015/T0 | f014_mimar | K1–K4 | Parent prerequisites | Accepted [ADR-0016](../../architecture/adr/0016-durable-domain-purchase-and-reconciliation.md); issue #48, `.worktrees/f-015`, `codex/feature/domain-purchase-48`. | Completed |
| F-015/T1 | f014_developer | K1 | F-015/T0 | Dashboard/MCP, quote authorization, replay, competing reservation and account/entitlement rechecks local PASS; included in integrated candidate gate. | Completed |
| F-015/T2 | f014_developer | K2 | F-015/T1 | Single purchase POST, lost response/reclaim, changed-price rejection and stale lease/eligibility before dispatch checked locally; final full package pending. | Completed |
| F-015/T3 | f014_developer | K3 | F-015/T2 | Developer correction verified: absent zone retryable, true conflict preserved, same one purchase/domain and DNS write after provisioning. | Completed |
| F-015/T4 | f014_developer | K1–K4 | F-015/T1, F-015/T2, F-015/T3 | Corrected candidate full 37 PASS / 1 opt-in skip, target 7 PASS, build/lint/format and reported 754/792 (95.20%) changed runtime coverage; source frozen. | Completed |
| F-015/T6 | f014_reviewer | K1–K4 | F-015/T4 | PASS on exact `e274bcc1`; independently reproduced 754/792 (95.20%) and Architect ADR-0016 compatible. | Completed |
| F-015/T5 | f014_tester | K1–K4 | F-015/T6 | Independent K1–K4 local synthetic PASS on exact `e274bcc1`: actual channel confirmations, restart/reconciliation, failed provider no repeat, delayed zone and actual existing publication preserved. | Completed |
| F-015/T8 | f014_developer | K1–K4 | F-015/T5 | No mandatory application CI; exact tree has no tracked app workflow and live develop protection false/rules empty, Pages only. | Completed |
| F-015/T7 | Product Owner | K1–K4 | F-015/T8 | [Accept local scope on exact e274bcc1](https://github.com/yildizib/codomain/issues/48#issuecomment-7585896206); real operating gate remains distinct. | Completed |
| F-015/T9 | f014_developer | K1–K4 | F-015/T7 | [PR #50](https://github.com/yildizib/codomain/pull/50) integrated at `824ac89f` with delivery tree identical to `b204de3`; [#48 closure and scoped cleanup verified](https://github.com/yildizib/codomain/issues/48#issuecomment-7586003433). #49 remains open. | Completed |
| F-015/T10 | Product Owner | K1–K4 | F-015/T9 | [Operating gate #49](https://github.com/yildizib/codomain/issues/49): authorized registrar account/config and credentialed sandbox verification, production enablement and real purchase/DNS evidence with separate authorization. Loopback-only code cannot perform them. | Replaced by [F-021](../F-021-custom-domain-launch/tasks.md). Previous status: Engelli. |
| F-015/T11 | OpenCode Mimar · Sol `medium` | External readiness | F-015/T9 | ADR-0016 retained; documented public contract supports a synthetic stand-alone harness, live acceptance remains open. | Completed |
| F-015/T12 | OpenCode Developer · Terra `low` | K49a–K49b | T11 | [Replacement `9cc70dc`](teslim-kaydi.md#t12-final-mocked-candidate) and exact locked-install/build/test proof verified on the accepted synthetic candidate. | Completed |
| F-015/T13 | OpenCode Reviewer · Terra `medium` | K49a–K49b | T12 candidate, T17 opinion | [Cleared exact `9cc70dc`](teslim-kaydi.md#t13-final-review) with Mimar opinion. | Completed |
| F-015/T14 | OpenCode Tester · Terra `low` | K49a–K49b | T13 | [Both synthetic criteria PASS](teslim-kaydi.md#t14-independent-synthetic-acceptance), exact `9cc70dc`, approval 09:44:50Z. | Completed |
| F-015/T15 | OpenCode QA · Terra `low` | K49a–K49b | T14, applicable CI | [Synthetic QA PASS](teslim-kaydi.md#t15-qa-and-scoped-acceptance) on fixed `9cc70dc`. | Completed |
| F-015/T16 | Product Owner | K49a–K49b | T15 | [Scoped acceptance recorded](teslim-kaydi.md#t15-qa-and-scoped-acceptance); #49 operating gate remains open. | Completed |
| F-015/T17 | OpenCode Mimar · Sol `medium` | K49a–K49b | T12 candidate | [ADR-0016 isolation and residual freshness cleared](teslim-kaydi.md#t17-final-candidate-assessment) on exact `9cc70dc`. | Completed |
| F-015/T18 | OpenCode Developer · Terra `low` | K49a–K49b delivery | T16 | [Synthetic preparation integrated and cleaned up](teslim-kaydi.md#t18-synthetic-publication). The operating gate #49 remains open. | Completed |

## Reopened work for #49

- F-015/T12, T13, T17 · `50ad6c8`: independent review must check corrected fixture fidelity; candidate baseline PASS is not sufficient when assertions omit documented fields.
- F-015/T12, T13, T17 · `b45eebf`: wire/dispatch findings addressed. Return K49a for a conservative synthetic freshness check on both workflow and same-name resource; no claim of provider ownership through timestamps alone.

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

- F-015/T3, T4 and T6 · Exact `a2e7a46` Architect found empty successful DNS zone list treated as terminal Conflict, preventing recovery from normal provisioning delay. Valid zero zones should stay retryable, genuine mismatch/multiple/record conflicts remain conflicts. Also verify official registrant.name location against fixture and adapter shape, correct only documented mismatch. [Issue finding](https://github.com/yildizib/codomain/issues/48#issuecomment-7585706401).

- Registrant schema concern withdrawn after independent comparison of official request schema and guide: `contacts.registrant.postal_info.name` is the documented field; the existing serialized payload had that shape. [Architect clarification](https://github.com/yildizib/codomain/issues/48#issuecomment-7585736853). DNS recoverability remains open until corrected candidate verification.

- Original DNS recoverability finding verified closed on `e274bcc1aa70fe4edb1ce54e2e694821fb6b899a` by Reviewer, Architect and independent Tester. [Verified closure](https://github.com/yildizib/codomain/issues/48#issuecomment-7585877903).
