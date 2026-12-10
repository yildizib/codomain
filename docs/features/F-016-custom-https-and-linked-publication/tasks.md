# F-016 · Custom HTTPS and linked publication tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-4)

Parent item: **F-016**. Start after: [F-008](../F-008-updates-rollback-and-offline-control/plan.md), [F-014](../F-014-connect-existing-domains/plan.md), [F-015](../F-015-domain-purchase/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-016/T1 | f016_architect | K1 | Local prerequisites | Accepted [ADR-0017](../../architecture/adr/0017-custom-certificates-and-linked-publication.md), exact SAN and fresh approval. | Tamamlandı |
| F-016/T2 | f016_certificates | K2, K3 | F-016/T1 | Certificate validation/private storage, local paid order, Caddy provisioning and install recovery; `.worktrees/f-016`, `codex/feature/custom-https-52`. | Sürüyor |
| F-016/T3 | f016_linked | K3 | F-016/T1 | Final delivery `82d9f8b` in `.worktrees/f-016-linked`, `codex/feature/linked-publication-52`; build/lint/format and focused PostgreSQL/HTTP 2 PASS, stale approval, fresh linked publish/rollback, expired live and offline eligibility. Full migration-integrated gate pending. | Tamamlandı |
| F-016/T11 | f016_linked | K2, K3 | F-016/T1, stable material contract | Corrected `7abd749` atop `ad4d5f6`; durable queued/dispatched/complete synthetic order references, key/cert/exact immutable generation checks. 15 targeted PASS, 87.15% verifier lines; retirement-journal integration in T4. | Tamamlandı |
| F-016/T4 | f016_certificates | K1–K4 | F-016/T2, F-016/T3, F-016/T11 | Integrate task deliveries, freeze candidate and full applicable build/format/lint/tests/coverage. | Bekliyor |
| F-016/T6 | Reviewer | K1–K4 | F-016/T4 | Exact candidate review including Architect assessment. | Bekliyor |
| F-016/T5 | Tester | K1–K4 | F-016/T6 | Independent local actual two-host HTTPS publish/rollback/Offline behavior and both cert paths. | Bekliyor |
| F-016/T8 | Developer | K1–K4 | F-016/T5 | Required CI or inapplicable. | Bekliyor |
| F-016/T7 | Product Owner | K1–K4 | F-016/T8 | Decide local acceptance, preserve actual external unknowns. | Bekliyor |
| F-016/T9 | Developer | K1–K4 | F-016/T7 | Merge accepted local candidate and scoped worktree/branch cleanup. | Bekliyor |
| F-016/T10 | Product Owner | K1–K4 external | Phase 5 | Real authorized certificate provider/SSL and public HTTPS proof, not a local development prerequisite. | Engelli |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

- F-016/T11 and T4 · Pre-freeze integration found durable synthetic order key/cert references absent from restore verifier and existing Removed transition retaining Ready selected material inconsistent with verifier contract. Correct scope-limited order references and safe terminal removal/reconciliation before freeze. [Issue finding](https://github.com/yildizib/codomain/issues/52#issuecomment-7586603267).
