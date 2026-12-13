# F-016 · Custom HTTPS and linked publication tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-4)

Parent item: **F-016**. Start after: [F-008](../F-008-updates-rollback-and-offline-control/plan-prev1.md), [F-014](../F-014-connect-existing-domains/plan-prev1.md), [F-015](../F-015-domain-purchase/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-016/T1 | f016_architect | K1 | Local prerequisites | Accepted [ADR-0017](../../architecture/adr/0017-custom-certificates-and-linked-publication.md), exact SAN and fresh approval. | Completed |
| F-016/T2 | f016_certificates | K2, K3 | F-016/T1 | Corrected `cf58375`: expired predecessor unselected after successful reload, immutable material retained and valid retry allowed; per-domain reconciliation continues other retirements. | Completed |
| F-016/T3 | f016_linked | K3 | F-016/T1 | Final delivery `82d9f8b` in `.worktrees/f-016-linked`, `codex/feature/linked-publication-52`; build/lint/format and focused PostgreSQL/HTTP 2 PASS, stale approval, fresh linked publish/rollback, expired live and offline eligibility. Full migration-integrated gate pending. | Completed |
| F-016/T11 | f016_linked | K2, K3 | F-016/T1, stable material contract | Corrected `7abd749` atop `ad4d5f6`; durable queued/dispatched/complete synthetic order references, key/cert/exact immutable generation checks. 15 targeted PASS, 87.15% verifier lines; retirement-journal integration in T4. | Completed |
| F-016/T4 | f016_certificates | K1–K4 | F-016/T2, F-016/T3, F-016/T11 | Corrected `cf58375` build/lint/format, 42 PASS / 2 SKIP (fixture E2E separately PASS), real Caddy restart PASS, reported TS 1294/1378 (93.90%), recovery delta 54/54. | Completed |
| F-016/T6 | review | K1–K4 | F-016/T4 | Exact `cf58375` Reviewer PASS, Mimar ADR-0017 compatible, reported recovery regression and 1294/1378 mapping independently reproduced; named full suite checked. | Completed |
| F-016/T5 | f016_tester | K1–K4 | F-016/T6 | Independent K1–K4 local PASS on exact `cf58375`: actual fresh Caddy/PG 26 checks and 9 supplemental authorization/SAN/recovery checks; restart and independent DB/material readings. | Completed |
| F-016/T8 | f016_certificates | K1–K4 | F-016/T5 | No tracked application workflow or mandatory checks; live develop unprotected, branch rules empty, Pages only. | Completed |
| F-016/T7 | Product Owner | K1–K4 | F-016/T8 | [Local exact cf58375 accepted](https://github.com/yildizib/codomain/issues/52#issuecomment-7587161663); actual provider/public trust UNKNOWN. | Completed |
| F-016/T9 | f016_certificates | K1–K4 | F-016/T7 | Integrate accepted local candidate, preserve evidence, close #52 and clean both task-owned worktrees/branches only. | Completed · [closure evidence](https://github.com/yildizib/codomain/issues/52#issuecomment-7587260235) |
| F-016/T10 | Product Owner | K1–K4 external | Phase 5 | [Issue #53](https://github.com/yildizib/codomain/issues/53): real authorized certificate provider/SSL and public HTTPS proof, not a local development prerequisite. | Replaced by [F-021](../F-021-custom-domain-launch/tasks.md). Previous status: Engelli. |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

- F-016/T11 and T4 · Pre-freeze integration found durable synthetic order key/cert references absent from restore verifier and existing Removed transition retaining Ready selected material inconsistent with verifier contract. Correct scope-limited order references and safe terminal removal/reconciliation before freeze. [Issue finding](https://github.com/yildizib/codomain/issues/52#issuecomment-7586603267).
- F-016/T4 · Local integrated customer-cert dashboard + trusted V1 HTTPS passed; first synthetic order endpoint returned 400 due to fixture OpenSSL binary/config mismatch (not a confirmed product defect). Correct fixture and repeat both certificate paths. [Issue checkpoint](https://github.com/yildizib/codomain/issues/52#issuecomment-7586772330).
- F-016/T2, T4 and T6 · Exact `18b5122` Mimar and Reviewer found expired predecessor trusted-handshake requirement can indefinitely retain Staged after failed/interrupted replacement, blocking subsequent valid install and unrelated retirements. Fail closed on expired prior generation, preserve required immutable material, permit valid retry after confirmed reload; isolate per-domain recovery failures. [Issue finding](https://github.com/yildizib/codomain/issues/52#issuecomment-7586951125).

- All reopened issues and fixture checkpoint independently verified resolved on exact `cf58375`: [closure](https://github.com/yildizib/codomain/issues/52#issuecomment-7587151959). Real external proof remains #53, not part of this closure.
