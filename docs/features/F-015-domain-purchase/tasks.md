# F-015 · Domain purchase tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-4)

Parent item: **F-015**. Start after: [F-014](../F-014-connect-existing-domains/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-015/T0 | f014_mimar | K1–K4 | Parent prerequisites | Accepted [ADR-0016](../../architecture/adr/0016-durable-domain-purchase-and-reconciliation.md); issue #48, `.worktrees/f-015`, `codex/feature/domain-purchase-48`. | Tamamlandı |
| F-015/T1 | f014_developer | K1 | F-015/T0 | Dashboard/MCP, quote authorization, replay, competing reservation and account/entitlement rechecks local PASS; included in integrated candidate gate. | Tamamlandı |
| F-015/T2 | f014_developer | K2 | F-015/T1 | Single purchase POST, lost response/reclaim, changed-price rejection and stale lease/eligibility before dispatch checked locally; final full package pending. | Tamamlandı |
| F-015/T3 | f014_developer | K3 | F-015/T2 | Pending allocation, F-014 conflict, DNS read-back/conflict and concurrent routing worker guard, retained existing platform HTTP/approval/version local PASS. | Tamamlandı |
| F-015/T4 | f014_developer | K1–K4 | F-015/T1, F-015/T2, F-015/T3 | Integrated local verification PASS: full 37 pass / 1 opt-in skip, target 7 pass, build/lint/format pass, reported changed runtime lines 748/787 (95.04%); candidate freeze pending. | Tamamlandı |
| F-015/T6 | f014_reviewer | K1–K4 | F-015/T4 | Review frozen exact candidate, complete runtime coverage, failure semantics, scope and Architect assessment. | Sürüyor |
| F-015/T5 | Tester | K1–K4 | F-015/T6 | Independently verify success, failure and reconciliation after provider success without double purchase. | Bekliyor |
| F-015/T8 | Developer | K1–K4 | F-015/T5 | Verify mandatory CI or why inapplicable. | Bekliyor |
| F-015/T7 | Product Owner | K1–K4 | F-015/T8 | Accept only verified scope and explicitly record outstanding external provider gates. | Bekliyor |
| F-015/T9 | Developer | K1–K4 | F-015/T7 | Integrate accepted candidate, preserve evidence, close issue and clean task-owned branch/worktree only if complete. | Bekliyor |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
