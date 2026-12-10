# Delivery record · F-016

**Item:** Custom HTTPS and linked publication · **Phase:** 4 · **Status:** Sürüyor · [Issue #52](https://github.com/yildizib/codomain/issues/52)
**Product Owner:** primary agent · [Main task](../../TASKS.md#phase-4) · [Scope](plan.md) · [Tasks](tasks.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Agree SSL provider, wildcard coverage and approval behavior when hostname membership changes. | Pending | UNKNOWN |
| K2 | Support customer certificates without an extra SSL fee and fulfill purchased certificates. | Pending | UNKNOWN |
| K3 | Serve eligible addresses through Caddy and coordinate shared live versions with per-address status. | Pending | UNKNOWN |
| K4 | Publish and roll back across two HTTPS hosts, then repeat with one offline and verify both certificate paths. | Pending | UNKNOWN |

## Current handoff

2026-12-04 · Planned for Phase 4. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-016/T1 once the listed prerequisites are satisfied. PO confirms SSL provider, wildcard coverage and whether changed publication scope requires fresh approval. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-10 · Local prerequisite F-015 accepted; external issue #49 deferred to Phase 5, not closed. F-016 issue #52 and `.worktrees/f-016`, branch `codex/feature/custom-https-52` from `7466dc540ee9593f3a053ffc4a8955368c44da50`. Architect assessing provider and HTTPS/approval boundaries; no source candidate yet.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. Accepted [ADR-0017](../../architecture/adr/0017-custom-certificates-and-linked-publication.md). T2 certificate/material/loader contract assigned f016_certificates in primary issue worktree; T3 shared linked publishing assigned f016_linked in `.worktrees/f-016-linked`, branch `codex/feature/linked-publication-52`, same exact base. Both share agreed readiness table; no conflicting file writes. Integration owner T4 receives both deliveries for full local verification; real provider/public TLS T10 deferred to Phase 5.

2026-12-10 · Progress: 2 / 10 leaf tasks complete. T3 isolated delivery `82d9f8b` (supersedes `cd8d0e0`, migration-compatible fixture only) reports build/lint/format and focused PostgreSQL/HTTP 2 PASS. Stale target approval preserves V1; fresh Publish, Rollback, expired certificate live 404 and explicit Offline exclusion covered. T2 initial validator/migration build and targeted certificate validation PASS, remaining order/provisioner/Caddy/recovery work in progress. Both task-owned dependency installs succeeded offline; full integrated gates pending.

2026-12-10 · Progress: 2 / 11 leaf tasks complete. T11 separated existing ADR-0017 restore-validation work from T2 once material paths stabilized, assigned f016_linked after T3 delivery. T2 remains owner of migration, immutable material, staged install, order and Caddy; T11 owns restore verifier only. Shared archive HTTPS role custom/generations/<storage_key>.pem and custom/selected/<domain_id>.pem; runtime socket excluded. Both developers coordinate exact staging schema before edits, no scope expansion. T4 waits on T2/T3/T11.

2026-12-10 · Progress: 3 / 11 leaf tasks complete. T11 isolated delivery `ad4d5f6` atop `82d9f8b` verifies restored private DB query contract, selected/immutable certificate bytes, key/fingerprint/date, missing/unsafe/mismatched paths and Staged/Removed-ready state. 15 focused PASS; verifier line coverage 122/148 (82.43%); build/lint/format PASS. Mocked DB and standalone local TLS only, actual clean-host restore remains T-006 / final acceptance. T2 integrating durable staging/loader recovery; T4 will include both linked worktree commits and verify actual integrated Caddy paths.

2026-12-10 · Progress after reopening: 2 / 11 leaf tasks complete. [Integration finding](https://github.com/yildizib/codomain/issues/52#issuecomment-7586603267): T11 verifier missing durable synthetic order references; Removed lifecycle lacks aligned Ready/selected material retirement. Linked Developer reworks T11 after exact order schema; primary integration owner resolves terminal removal. Isolated actual cached Caddy fixture PASS: private Unix 0660 socket GET/forced reload, strict SNI with trusted fixture CA fingerprint before/replacement/restored, loopback only; evidence `/private/tmp/codomain-f016-caddy-evidence/{run.py,result.json}`. This is not compiled-app integrated proof. No real provider or SSL claims.

2026-12-10 · Progress: 3 / 11 leaf tasks complete. T11 correction `7abd749` verifies durable synthetic order references independently (15 targeted PASS, 87.15% verifier line coverage); primary developer reports actual PostgreSQL Removed transition enqueues retirement, fake-ingress failure retains nonserving tombstone/queue, retry clears selection/Ready/queue. T4 will integrate all linked commits and enforce unresolved retirement rejection in restore verification. Issue finding remains open pending integrated and independent evidence.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Pending |
| Accepted commit and criterion results | Pending |
| Independent Tester and Reviewer reports | Pending |
| Product Owner decision, rationale and closure | Pending |
