# Delivery record · F-015

**Item:** Domain purchase · **Phase:** 4 · **Status:** Engelli (local slice accepted; external gate) · [Local issue #48](https://github.com/yildizib/codomain/issues/48) · [Operating gate #49](https://github.com/yildizib/codomain/issues/49)
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-4) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Agree registrar integration and associate purchase intent with account and requested hostname. | Local owner dashboard/MCP quote/confirm, foreign denial, immutable terms, default disabled, persistence. | Local PASS; external UNKNOWN |
| K2 | Handle provider success, failure and uncertain outcomes before retrying purchase. | Synthetic provider lost response, failed workflow, new OS worker and separate PG; one POST. | Local PASS; external UNKNOWN |
| K3 | Register the purchased hostname and configure routing automatically. | Synthetic registration and DNS read-back, absent zone retries, same Pending allocation, unrelated records and approvals preserved. | Local PASS; external UNKNOWN |
| K4 | Verify successful purchase, failed purchase and retry after provider success without duplicating the purchase. | Independent fixture and supplement on `e274bcc1`, post-operation separate PG and provider counters; actual loopback HTTP publication unchanged. | Local PASS; external UNKNOWN |

## Current handoff

2026-12-12 · Progress 18 / 19 leaf tasks complete. T18 synthetic publication and cleanup verified. The only remaining F-015 leaf task is T10, the authorized real operating gate [#49](https://github.com/yildizib/codomain/issues/49).

### T18 synthetic publication

[PR #61](https://github.com/yildizib/codomain/pull/61) merged to `develop` at `8b994c34cfe39221910409ef94fc7d437d6413bb`. Validated head `0983ad327a4745c0d31abd56e43666b7dbf3e971` and merge tree `fbae96aad559ab668131bc753a02dccc89c22497` match, and fixture bytes match accepted `9cc70dc`. The exact combined build, lint, format and locked install passed; eight focused tests and 55 baseline tests passed, with two optional skips. The local and remote `feature/registrar-contract-49` branches and both task worktrees were removed after evidence and generated artifacts were retained separately. See [merge evidence](https://github.com/yildizib/codomain/issues/49#issuecomment-7649534929) and [final cleanup](https://github.com/yildizib/codomain/issues/49#issuecomment-7649554849). No real provider, billing, DNS or ownership verification is claimed.

2026-12-12 · T18 assigned after #58 PR #60 merged on `develop` at `f2418de`. Accepted harness `9cc70dc` remains the reference; compare the combined candidate harness to it and verify exact combined install/build/test results before PR. The actual registrar gate #49 will remain open.

2026-12-12 · T15 QA PASS, T16 scoped PO acceptance on exact `9cc70dc`. Progress 17 / 19 leaf tasks complete. T18 publication follows #58 integration to validate against the new `develop` base; no registrar PR yet. Actual #49 operation remains blocked separately.

### T15 QA and scoped acceptance

**QA PASS and PO acceptance for synthetic K49a–K49b only**, `9cc70dc086076f6dc0546c2dde29203d73ebf5a2` / tree `5b497dcf82a48ac3fc6d017b82787e3db00f2393`. Same-candidate [Mimar](#t17-final-candidate-assessment), [Reviewer](#t13-final-review), and [independent Tester](#t14-independent-synthetic-acceptance) confirmed the bounded in-memory assertions and corrected uncertainty failures. Locked install and host checks passed; baseline 50 PASS / two optional skips, no application CI, no changed production lines and no image inputs affected. The fixture provides a repeatable request/response check for documented fields without wiring the synthetic rules to production. Provider ownership, billing, registration, provider enforcement, durable recovery and actual DNS remain UNKNOWN. #49 remains open.

2026-12-12 · Independent T14 PASS on exact `9cc70dc`, both local K49a–K49b, approval 09:44:50Z. No app workflow on candidate and no required checks on `develop`; no CI-only criteria. T15 QA assigned. Progress 14 / 18. #49 stays open; no registrar PR yet.

### T14 independent synthetic acceptance

Exact `9cc70dc086076f6dc0546c2dde29203d73ebf5a2` / tree `5b497dcf82a48ac3fc6d017b82787e3db00f2393`. Eight independent focused checks PASS in clean detached worktree. The in-memory contract harness exercises mode-specific canonical paths and body, eligibility from a synthetic check response, one attempted create, unresolved ambiguous/mismatched reads including an older registration resource, and a limited DNS readiness predicate. These are synthetic contract checks only: no Cloudflare operation, bill, binding of legal ownership, production enforcement or DNS. Test worktree released.

2026-12-12 · T13 and T17 cleared `9cc70dc` for independent T14 in clean detached `.worktrees/f-015-registrar-test`. Progress 13 / 18; #49 open. No app workflow exists on this candidate, and no required `develop` status checks were found.

### T13 final review

Reviewer confirmed the older-resource regression, prior request/body and price/check assertions, exact locked-install/build checks and test-only production equivalence. Incorporated [same-candidate Mimar clearance](#t17-final-candidate-assessment). Candidate `9cc70dc` cleared for independent synthetic testing only; actual provider authority, billing, registration and DNS remain unverified.

2026-12-12 · T17 architecture cleared `9cc70dc`; T13 must incorporate the exact opinion before independent T14. Progress 12 / 18; #49 remains open.

### T17 final candidate assessment

Mimar confirms `9cc70dc086076f6dc0546c2dde29203d73ebf5a2` / tree `5b497dcf82a48ac3fc6d017b82787e3db00f2393` preserves ADR-0016 isolation. `test/registrar-contract.test.js:157–185,203–211,332–384`: the simulated workflow and registration resource both use the same mock cutoff; an older resource paired with a fresh workflow remains unresolved, with canonical reads and no second create. Timestamp rules are a conservative synthetic check, not actual provider ownership, causality or restart proof. No external operations.

2026-12-12 · Replacement `9cc70dc` delivered and verified by PO at HEAD. T13 and T17 reassigned on exact candidate; no independent test or PR yet. Progress remains 11 / 18 leaf tasks complete; #49 operating gate open.

### T12 final mocked candidate

`9cc70dc086076f6dc0546c2dde29203d73ebf5a2`, tree `5b497dcf82a48ac3fc6d017b82787e3db00f2393`. Developer adds a fresh-workflow/older-resource unresolved check and applies the mock cutoff to both records. Locked install, build, lint, format, eight focused tests and baseline (50 PASS, two opt-in skips) passed on exact candidate with OpenSSL 3.5.9 and isolated test services. Test-only, no production image input changes or real provider traffic. Worktree released; prior logs preserved.

2026-12-12 · T13 provisionally cleared `b45eebf` before the T17 residual K49a finding and released the worktree. T12 reassigned for that narrow correction and an exact locked-install/build baseline. Node 22 production-image build is not a requirement for this test-only slice: the Dockerfile copies unchanged production/build inputs, not the harness. It has not been run for this candidate and is not claimed. Progress 11 / 18; independent Tester still waits for clearance.

2026-12-12 · T17 reviewed `b45eebf`: K49b is ready for independent testing once the candidate clears K49a. Reviewer still owns read-only access; no source writes before release. Progress remains 11 / 18; #49 open.

### T17 replacement assessment

`b45eebff7beda1844f3bdae594e556f417a93afe`: wire shape, quoted eligibility gating and ADR-0016 disconnected boundary align. K49a remains blocked because the simulated reconciliation accepts a same-name registration resource that predates the intent when its paired workflow is recent (`test/registrar-contract.test.js:155–182,203–211,299–328`). Extend the conservative synthetic validity rule to both records. Timestamp checks alone cannot establish real provider ownership or causal linkage. No tests or external operations performed in this assessment.

2026-12-12 · Replacement `b45eebf` delivered and checked at HEAD. T13 Reviewer and T17 Mimar reassigned on exact candidate. Progress remains 11 / 18; #49 operating gate open and independent Tester waits. No PR.

### T12 replacement mocked candidate

`b45eebff7beda1844f3bdae594e556f417a93afe`, tree `d4dd874fa6fbdfa8e504d4fe68d394483126da1e`. Developer amended documented check/create/read fixtures, same-mode canonical reconciliation paths and no-repeat dispatch assertions, with defensive assumptions labelled. Exact build, lint, format and seven focused tests PASS; full 49 PASS with two opt-in skips under OpenSSL 3.5.9. Only `test/registrar-contract.test.js` changed from base; no provider access or production wiring. Detailed logs retained for independent review. Worktree released.

2026-12-12 · T13 requested changes on `50ad6c8`, incorporating T17. Reviewer confirmed weak create-body and response-driven price assertions and synthetic status/freshness surrogate fields. Worktree released. T12 Developer reassigned on the same branch; next is replacement Mimar/Reviewer assessment. #49 remains open; no PR.

2026-12-12 · T17 found a synthetic contract gap on `50ad6c8`. Hold T12 and T17 pending corrected fixtures. Reviewer receives this opinion and retains the read-only worktree until release; no production change or actual provider action. Progress remains 11 / 18 leaf tasks complete.

### T17 candidate assessment

ADR-0016 isolation and local-only scope are intact. K49a–K49b are not proven: `test/registrar-contract.test.js:30–66,88–181` must assert the documented create body and check response, represent the published status/link fields rather than precomputed freshness flags, and keep missing, stale, mismatched or unreadable reconciliation evidence unresolved on canonical mode/account paths. Retain the one-create trace and limited local DNS predicate. This assessment covers fixture fidelity; no claim of production or sandbox execution.

2026-12-12 · On exact `50ad6c8`, baseline passed with OpenSSL 3 (49 PASS, 2 opt-in skips). Developer released the branch and worktree. T13 Reviewer and T17 Mimar are reviewing in parallel; independent Tester waits for clearance. Progress: 11 / 18 leaf tasks complete. #49 external acceptance remains open.

### T12 mocked contract candidate

`50ad6c85a30888e7a1103e2c575e99664acecb86`, tree `4f33e9f552fe7312c9f37314d54afa6a15737082`, adds only `test/registrar-contract.test.js`. Build, lint, format, seven focused mocks and baseline (49 PASS, two opt-in skips) passed under OpenSSL 3.5.9, PostgreSQL 17.12 and isolated local fixtures. The earlier system LibreSSL run's two certificate failures are retained. No product code changed, so changed production-line coverage is not applicable; production image not rebuilt for this synthetic slice.

2026-12-12 · T12 checkpoint at `50ad6c85a30888e7a1103e2c575e99664acecb86`: build, lint, format and seven isolated mocks passed. The earlier baseline on an earlier test tree failed two certificate tests; run the exact fixed candidate with the known-good OpenSSL 3 and isolated prerequisite setup before Reviewer. Keep the initial result and do not infer an environment-only failure without evidence. Progress: 11 / 17 leaf tasks complete; #49 remains open and no PR exists.

2026-12-12 · Progress: 11 / 17 leaf tasks complete. T11 Mimar confirmed ADR-0016 on `5943ccb`; T12 assigned on `feature/registrar-contract-49` for a disconnected mocked harness. Authenticated sandbox/live behavior, price-cap enforcement, legal registrant, billing and DNS evidence are not established by public documents or fixtures.

2026-12-04 · Planned for Phase 4. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-015/T1 once the listed prerequisites are satisfied. PO selects the registrar and confirms provider support for purchase reconciliation and automatic DNS. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-10 · Progress: 0 / 10 leaf tasks complete. F-014 integrated at `1453e53b7bc23e6b86c8f32df6ffcfcdc31c883a`. PO selected Cloudflare Registrar following Architect research, authorized local deterministic provider-contract verification and disabled external provider mutations/expenditure. Architect owns T0 for issue #48, branch `codex/feature/domain-purchase-48`, worktree `.worktrees/f-015`; actual sandbox credentials and real purchase/DNS evidence remain external gates. No candidate yet.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. Architect completed [ADR-0016](../../architecture/adr/0016-durable-domain-purchase-and-reconciliation.md), accepted by PO. Developer owns T1–T4 sequentially on the assigned issue branch/worktree. First implement authorized quoted purchase-intent contract, then durable processing, safe attachment/routing and full integrated local verification. No real provider calls or payment permitted.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. Shared implementation T1–T3 in progress, no frozen candidate. Developer reports initial local PostgreSQL/loopback fixture PASS for dashboard and MCP quote/confirmation/status, a changed quote blocking dispatch, loss of registration response reconciled with exactly one POST, Pending attachment and a lost DNS write response recovered without a duplicate record. Selected 4 tests and preliminary build/lint/format PASS. Remaining: competing reservation, changed identity/entitlement and stale lease, provider failure/unknown status, conflicting DNS and concurrent worker guards, full package and complete changed-line coverage. Tester prepared an independent matrix; external access/charges/DNS not exercised.

2026-12-10 · Progress: 4 / 10 leaf tasks complete, subject to integrated gates. Developer local targeted checks: competing accounts one reservation; revoked/inactive/stale lease rejects dispatch with zero POST; conflicting DNS leaves unrelated records; two routing workers do not duplicate a write; stale worker cannot complete. Existing platform HTTP 200 identical before/after, current approval and version unchanged, custom Pending HTTP 404. T4 full package and complete changed-line coverage in progress; no frozen candidate yet.

2026-12-10 · Progress: 5 / 10 leaf tasks complete. Developer reports final-source build/lint/format PASS, full sequential suite 37 passed / zero failed / one opt-in ClamAV skipped, targeted seven PASS, changed runtime source mapping 748/787 (95.04%) with no missing files. Evidence and reproduction commands `/private/tmp/codomain-f015-evidence/`, subject to independent Reviewer. Quote/intent stores one-year/no-renew terms, protects configured hostnames, and sanitizes registrant errors. Worker adapter limited to explicitly enabled loopback synthetic fixture; real provider and public DNS remain unvalidated and unavailable in this slice. Freeze then Reviewer and exact Architect assessment before independent Tester.

2026-12-10 · Progress after reopening: 3 / 10 leaf tasks complete. Exact candidate `a2e7a4625947403109d349ceada3b52de8d01cac`, tree `555685b29effb03d79b4ceb5648748e9c4d3d94c`; Reviewer reproduced 748/787 (95.04%), no missing files, no direct code finding. Architect found a recoverability deviation: valid empty zone result is terminal Conflict instead of waiting for provisioning. Correct the classification, verify registrant.name placement against official payload and fix only if mismatch. [Issue finding](https://github.com/yildizib/codomain/issues/48#issuecomment-7585706401). Independent Tester waits for corrected candidate and review.

2026-12-10 · Architect and Developer confirmed the official registrar contact field `contacts.registrant.postal_info.name`; the original serialized shape matched it, and the concern was [withdrawn](https://github.com/yildizib/codomain/issues/48#issuecomment-7585736853). Developer reports initial zone-provisioning regression PASS (one purchase POST, one allocation, one DNS write after zone appears); full corrected candidate verification pending.

2026-12-10 · Progress: 5 / 10 leaf tasks complete. Developer corrected valid empty zone response (total_pages 0/1) to retryable Pending; invalid pagination/multiple/mismatched or foreign-account zone remains Conflict. Same registration/domain and DNS read-back verified after zone becomes available. Corrected build/lint/format, full suite 37 PASS / 1 opt-in ClamAV skip, targeted 7 PASS; reported runtime coverage 754/792 (95.20%), no missing files. Prior evidence `/private/tmp/codomain-f015-a2e7a46-evidence/`; corrected `/private/tmp/codomain-f015-zone-evidence/`. Exact new candidate freeze and independent review pending.

2026-12-10 · Progress: 6 / 10 leaf tasks complete. Corrected frozen source `e274bcc1aa70fe4edb1ce54e2e694821fb6b899a`, tree `16c4401cb8299a66715ea9ed03686313370ef7f1`. Exact Reviewer PASS and Architect ADR-0016 compatible; 754/792 (95.20%) reproduced. Architect verifies retryable zero-zone handling, genuine conflicts and unchanged other boundaries. T5 assigned exact commit with independently designed loopback/PG acceptance. Original issue finding remains open until independent confirmation.

2026-12-10 · Progress: 7 / 10 leaf tasks complete. Independent Tester on exact `e274bcc1` K1–K4 local synthetic PASS. Separate PostgreSQL reads and local HTTP provider counters confirm authorized dashboard/MCP quote/confirm, foreign origin/account denied with no intent, default-disabled state, stale lease no POST, lost response recovered by a new worker OS process, one purchase POST, delayed zone Pending then Ready for the same Pending domain and no unrelated DNS record change. Provider failed workflow remains Reconciling with two GETs and only one POST. Actual platform HTTP 200 same bytes before/after and online/current version/approval unchanged; pending custom host 404. Evidence `/private/tmp/codomain-f015-tester-evidence/` (independent.cjs/log, supplement.cjs/log, worker-once.cjs). Environment was cleaned; no provider access, expenditure, real DNS or HTTPS demonstrated. T8 mandatory CI verification in progress.

2026-12-10 · Progress: 9 / 11 leaf tasks complete (external operating gate now explicit as T10, preserving original F-015 requirement). [Architect finding verified closed](https://github.com/yildizib/codomain/issues/48#issuecomment-7585877903). No mandatory application CI, based on exact candidate tree and live protected=false/rules empty, Pages workflows only. [PO local acceptance](https://github.com/yildizib/codomain/issues/48#issuecomment-7585896206) authorizes metadata-only final integration and scoped cleanup, not real provider calls. [Issue #49](https://github.com/yildizib/codomain/issues/49) remains open for credentialed operating mode, external registration and DNS proof; F-016 prerequisites remain incomplete. No actual charges/provider operation authorized or performed.

2026-12-10 · Progress: 10 / 11 leaf tasks complete. Local [PR #50](https://github.com/yildizib/codomain/pull/50) merged at `824ac89f2d632e4e17f621986a47f327b36af827`; merged tree `62f15bcf45ca45aee3ba4ee1685405c2abb51d90` identical to accepted delivery `b204de3a5b9890b8653a61712b46b2037f3a5ca8`. [Local issue #48 closure and scoped cleanup](https://github.com/yildizib/codomain/issues/48#issuecomment-7586003433) verified. Bundle and prior/corrected raw evidence archived in `/private/tmp/codomain-f015-archive-b204de3/` (temporary local storage); local and remote task branch and worktree removed, unrelated F-004 preserved. Next: T10 / [#49](https://github.com/yildizib/codomain/issues/49) remains blocked until the authorized provider account/sandbox operating environment is available; separately authorize any real purchase/charge and DNS activity. F-016 depends on full F-015. Do not redo accepted local work or claim external PASS.

## Final acceptance

2026-12-10 · PO sequencing decision: [#49](https://github.com/yildizib/codomain/issues/49#issuecomment-7586286820) deferred to Phase 5 final acceptance; F-015 local 10/11 remains accepted and sufficient to start dependent local F-016. T10 remains open; do not claim real registrar or DNS evidence.

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | ADR-0016; exact `e274bcc1` compatible. Separation of durable purchase/reconciliation, Pending attachment, routing and local-only provider. |
| Accepted commit and criterion results | Local `e274bcc1aa70fe4edb1ce54e2e694821fb6b899a` K1–K4 PASS; full 37 PASS / 0 FAIL / 1 opt-in ClamAV skip; target 7 PASS; build/lint/format PASS; 754/792 (95.20%) changed executable line coverage verified. Actual external K1–K4 remain UNKNOWN. CI application not defined/required. |
| Independent Tester and Reviewer reports | [Verified closure/R&A](https://github.com/yildizib/codomain/issues/48#issuecomment-7585877903), [PO acceptance including independent evidence](https://github.com/yildizib/codomain/issues/48#issuecomment-7585896206); `/private/tmp/codomain-f015-zone-evidence/`, `/private/tmp/codomain-f015-tester-evidence/`, older candidate `/private/tmp/codomain-f015-a2e7a46-evidence/`. |
| Product Owner decision, rationale and closure | Accept local-only delivery because owner intent, one dispatch, read-only reconciliation, one nonserving domain and recoverable DNS preserve existing sites. [PR #50 integration, local #48 closure and scoped cleanup verified](https://github.com/yildizib/codomain/issues/48#issuecomment-7586003433); [real operating gate #49](https://github.com/yildizib/codomain/issues/49) blocked pending authorized environment and open. Not final full-feature acceptance. |
