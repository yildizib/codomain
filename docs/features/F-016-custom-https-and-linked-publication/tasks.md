# F-016 · Custom HTTPS and linked publication tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-4)

Parent item: **F-016**. Start after: [F-008](../F-008-updates-rollback-and-offline-control/plan.md), [F-014](../F-014-connect-existing-domains/plan.md), [F-015](../F-015-domain-purchase/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-016/T1 | f016_architect | K1 | Local prerequisites | Accepted [ADR-0017](../../architecture/adr/0017-custom-certificates-and-linked-publication.md), exact SAN and fresh approval. | Tamamlandı |
| F-016/T2 | f016_certificates | K2, K3 | F-016/T1 | Integrated `30ede71`: actual customer and synthetic paid dashboard paths, private material/retirement, compiled Caddy trusted TLS and replacement/restoration PASS. | Tamamlandı |
| F-016/T3 | f016_linked | K3 | F-016/T1 | Final delivery `82d9f8b` in `.worktrees/f-016-linked`, `codex/feature/linked-publication-52`; build/lint/format and focused PostgreSQL/HTTP 2 PASS, stale approval, fresh linked publish/rollback, expired live and offline eligibility. Full migration-integrated gate pending. | Tamamlandı |
| F-016/T11 | f016_linked | K2, K3 | F-016/T1, stable material contract | Corrected `7abd749` atop `ad4d5f6`; durable queued/dispatched/complete synthetic order references, key/cert/exact immutable generation checks. 15 targeted PASS, 87.15% verifier lines; retirement-journal integration in T4. | Tamamlandı |
| F-016/T4 | f016_certificates | K1–K4 | F-016/T2, F-016/T3, F-016/T11 | Integrated source `30ede71`, actual two-host E2E + restart PASS, 42 PASS / 2 standard-run skips (opt-in ClamAV and E2E separately PASS), build/lint/format, reported cumulative 1261/1349 (93.48%); metadata freeze pending. | Tamamlandı |
| F-016/T6 | Reviewer | K1–K4 | F-016/T4 | Exact candidate review including Architect assessment. | Sürüyor |
| F-016/T5 | Tester | K1–K4 | F-016/T6 | Independent local actual two-host HTTPS publish/rollback/Offline behavior and both cert paths. | Bekliyor |
| F-016/T8 | Developer | K1–K4 | F-016/T5 | Required CI or inapplicable. | Bekliyor |
| F-016/T7 | Product Owner | K1–K4 | F-016/T8 | Decide local acceptance, preserve actual external unknowns. | Bekliyor |
| F-016/T9 | Developer | K1–K4 | F-016/T7 | Merge accepted local candidate and scoped worktree/branch cleanup. | Bekliyor |
| F-016/T10 | Product Owner | K1–K4 external | Phase 5 | [Issue #53](https://github.com/yildizib/codomain/issues/53): real authorized certificate provider/SSL and public HTTPS proof, not a local development prerequisite. | Engelli |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

- F-016/T11 and T4 · Pre-freeze integration found durable synthetic order key/cert references absent from restore verifier and existing Removed transition retaining Ready selected material inconsistent with verifier contract. Correct scope-limited order references and safe terminal removal/reconciliation before freeze. [Issue finding](https://github.com/yildizib/codomain/issues/52#issuecomment-7586603267).
- F-016/T4 · Local integrated customer-cert dashboard + trusted V1 HTTPS passed; first synthetic order endpoint returned 400 due to fixture OpenSSL binary/config mismatch (not a confirmed product defect). Correct fixture and repeat both certificate paths. [Issue checkpoint](https://github.com/yildizib/codomain/issues/52#issuecomment-7586772330).
