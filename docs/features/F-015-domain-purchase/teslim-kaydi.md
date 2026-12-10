# Delivery record · F-015

**Item:** Domain purchase · **Phase:** 4 · **Status:** Sürüyor · [Issue #48](https://github.com/yildizib/codomain/issues/48)
**Product Owner:** primary agent · [Main task](../../TASKS.md#phase-4) · [Scope](plan.md) · [Tasks](tasks.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Agree registrar integration and associate purchase intent with account and requested hostname. | Pending | UNKNOWN |
| K2 | Handle provider success, failure and uncertain outcomes before retrying purchase. | Pending | UNKNOWN |
| K3 | Register the purchased hostname and configure routing automatically. | Pending | UNKNOWN |
| K4 | Verify successful purchase, failed purchase and retry after provider success without duplicating the purchase. | Pending | UNKNOWN |

## Current handoff

2026-12-04 · Planned for Phase 4. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-015/T1 once the listed prerequisites are satisfied. PO selects the registrar and confirms provider support for purchase reconciliation and automatic DNS. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-10 · Progress: 0 / 10 leaf tasks complete. F-014 integrated at `1453e53b7bc23e6b86c8f32df6ffcfcdc31c883a`. PO selected Cloudflare Registrar following Architect research, authorized local deterministic provider-contract verification and disabled external provider mutations/expenditure. Architect owns T0 for issue #48, branch `codex/feature/domain-purchase-48`, worktree `.worktrees/f-015`; actual sandbox credentials and real purchase/DNS evidence remain external gates. No candidate yet.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. Architect completed [ADR-0016](../../architecture/adr/0016-durable-domain-purchase-and-reconciliation.md), accepted by PO. Developer owns T1–T4 sequentially on the assigned issue branch/worktree. First implement authorized quoted purchase-intent contract, then durable processing, safe attachment/routing and full integrated local verification. No real provider calls or payment permitted.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. Shared implementation T1–T3 in progress, no frozen candidate. Developer reports initial local PostgreSQL/loopback fixture PASS for dashboard and MCP quote/confirmation/status, a changed quote blocking dispatch, loss of registration response reconciled with exactly one POST, Pending attachment and a lost DNS write response recovered without a duplicate record. Selected 4 tests and preliminary build/lint/format PASS. Remaining: competing reservation, changed identity/entitlement and stale lease, provider failure/unknown status, conflicting DNS and concurrent worker guards, full package and complete changed-line coverage. Tester prepared an independent matrix; external access/charges/DNS not exercised.

2026-12-10 · Progress: 4 / 10 leaf tasks complete, subject to integrated gates. Developer local targeted checks: competing accounts one reservation; revoked/inactive/stale lease rejects dispatch with zero POST; conflicting DNS leaves unrelated records; two routing workers do not duplicate a write; stale worker cannot complete. Existing platform HTTP 200 identical before/after, current approval and version unchanged, custom Pending HTTP 404. T4 full package and complete changed-line coverage in progress; no frozen candidate yet.

2026-12-10 · Progress: 5 / 10 leaf tasks complete. Developer reports final-source build/lint/format PASS, full sequential suite 37 passed / zero failed / one opt-in ClamAV skipped, targeted seven PASS, changed runtime source mapping 748/787 (95.04%) with no missing files. Evidence and reproduction commands `/private/tmp/codomain-f015-evidence/`, subject to independent Reviewer. Quote/intent stores one-year/no-renew terms, protects configured hostnames, and sanitizes registrant errors. Worker adapter limited to explicitly enabled loopback synthetic fixture; real provider and public DNS remain unvalidated and unavailable in this slice. Freeze then Reviewer and exact Architect assessment before independent Tester.

2026-12-10 · Progress after reopening: 3 / 10 leaf tasks complete. Exact candidate `a2e7a4625947403109d349ceada3b52de8d01cac`, tree `555685b29effb03d79b4ceb5648748e9c4d3d94c`; Reviewer reproduced 748/787 (95.04%), no missing files, no direct code finding. Architect found a recoverability deviation: valid empty zone result is terminal Conflict instead of waiting for provisioning. Correct the classification, verify registrant.name placement against official payload and fix only if mismatch. [Issue finding](https://github.com/yildizib/codomain/issues/48#issuecomment-7585706401). Independent Tester waits for corrected candidate and review.

2026-12-10 · Architect and Developer confirmed the official registrar contact field `contacts.registrant.postal_info.name`; the original serialized shape matched it, and the concern was [withdrawn](https://github.com/yildizib/codomain/issues/48#issuecomment-7585736853). Developer reports initial zone-provisioning regression PASS (one purchase POST, one allocation, one DNS write after zone appears); full corrected candidate verification pending.

2026-12-10 · Progress: 5 / 10 leaf tasks complete. Developer corrected valid empty zone response (total_pages 0/1) to retryable Pending; invalid pagination/multiple/mismatched or foreign-account zone remains Conflict. Same registration/domain and DNS read-back verified after zone becomes available. Corrected build/lint/format, full suite 37 PASS / 1 opt-in ClamAV skip, targeted 7 PASS; reported runtime coverage 754/792 (95.20%), no missing files. Prior evidence `/private/tmp/codomain-f015-a2e7a46-evidence/`; corrected `/private/tmp/codomain-f015-zone-evidence/`. Exact new candidate freeze and independent review pending.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Pending |
| Accepted commit and criterion results | Pending |
| Independent Tester and Reviewer reports | Pending |
| Product Owner decision, rationale and closure | Pending |
