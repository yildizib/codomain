# Delivery record · F-014

**Item:** Connect existing domains · **Phase:** 4 · **Status:** Tamamlandı · [Issue #46](https://github.com/yildizib/codomain/issues/46)
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-4) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Capture domain source, ownership, paid access and declared wildcard routing. | Independent fixture: foreign site, default entitlement, source/normalized name/wildcard on `a92979c`. | PASS |
| K2 | Provide the DNS record and target and verify control of the full hostname. | Local synthetic exact TXT and CNAME/A/AAAA instructions; missing/wrong/unavailable and entitlement/account recheck. | PASS |
| K3 | Attach a verified hostname to an existing site while preserving existing publications. | Unique Pending linkage, separate PostgreSQL reads, existing platform bytes, approval and version preserved. | PASS |
| K4 | Exercise correct and missing DNS and verify pending onboarding leaves existing addresses serving. | Local synthetic lookup + actual dashboard/MCP request/unavailable, existing HTTP 200 unchanged and custom HTTP 404. | PASS |

## Current handoff

2026-12-04 · Planned for Phase 4. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-014/T1 once the listed prerequisites are satisfied. PO and Architect settle wildcard DNS behavior and hostname-membership approval semantics with F-016 before activating linked addresses. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-10 · Progress: 0 / 10 leaf tasks complete. Phase 3 integrated. PO approved scoped operator entitlement, exact proof-first pending claims, and nonserving verified attachment. Architect records ADR-0015 on `codex/feature/connect-existing-domains-46`, `.worktrees/f-014` from `9bf23172cf63c7e5aa2b4fdb67ac632851c27e94`. External purchase, payment and TLS operations stay outside F-014.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. [ADR-0015](../../architecture/adr/0015-existing-custom-domain-proof-and-pending-attachment.md) accepted. Developer `f014_developer` owns T1–T4 in the assigned worktree.

2026-12-10 · Progress: 5 / 10 leaf tasks complete. Developer reports full integrated local verification and receives the frozen candidate for Reviewer and Architect before independent acceptance.

2026-12-10 · Progress after reopening: 4 / 10 leaf tasks complete. Reviewer on exact `a92979c81f8ced0665cf23bbd8257f98c2f968da` found the coverage denominator insufficient: mapping selected AST starts omits changed executable continuation lines and files lacking data. The Developer must correct the method and supply valid evidence before acceptance. [Open issue finding](https://github.com/yildizib/codomain/issues/46#issuecomment-7585110758).

2026-12-10 · The revised 277/315 line mapping on the same candidate included non-runtime TypeScript declarations. Developer and Reviewer are reconciling runtime-only classifications; the original coverage gate remains open. [Additional finding](https://github.com/yildizib/codomain/issues/46#issuecomment-7585147447).

2026-12-10 · Progress: 6 / 10 leaf tasks complete. Reviewer accepted the corrected changed executable source-line method (253/289, 87.54%); Developer supplied final refinement 250/286 (87.41%) on unchanged `a92979c`, pending Reviewer confirmation. Architecture assessment on this candidate is compatible with ADR-0015. Independent Tester assigned the same exact source for K1–K4. The issue finding remains open pending independent acceptance.

2026-12-10 · Final Reviewer PASS on exact `a92979c81f8ced0665cf23bbd8257f98c2f968da`: 250/286 (87.41%) changed executable lines, no missing files, type-only declarations excluded and executable continuation and SQL lines included. Reproducible map `/private/tmp/codomain-f014-review-evidence/lines-a92979c.tsv`; Architect confirmed compatible with ADR-0015. No blocking product-code finding. Independent Tester continues.

2026-12-10 · Tester initial local build, synthetic acceptance and focused repository test PASS on `a92979c`; existing platform returned unchanged HTTP 200, attached Pending custom hostname HTTP 404, approval/version state unchanged. Final T5 UNKNOWN because initial harness was derived from repository test, separate database checks were grouped for some operations and successful controlled DNS from user-channel path was not exercised. Scope and evidence gaps recorded in [issue checkpoint](https://github.com/yildizib/codomain/issues/46#issuecomment-7585191793). Tester assigned a separately designed focused follow-up; evidence `/private/tmp/codomain-f014-tester-evidence/`.

2026-12-10 · Progress: 7 / 10 leaf tasks complete. Independent Tester K1–K4 PASS on exact `a92979c81f8ced0665cf23bbd8257f98c2f968da`, independent.cjs and independent.log in the Tester evidence directory. Independent new fixture reads PostgreSQL separately after each operation; exact proof, missing/incorrect/unavailable DNS, entitlement revocation/inactive account during proof, foreign site, competing claims and repeat behavior verified. Prior real local platform HTTP/approval/version evidence retained. Accepted synthetic scope combines service DNS seam and real dashboard/MCP request/unavailable path. No successful TXT through a real user-channel resolver or actual external DNS/TLS demonstrated. Mandatory CI definition/policy verification assigned after Tester PASS.

2026-12-10 · Progress: 9 / 10 leaf tasks complete. [Reviewer findings](https://github.com/yildizib/codomain/issues/46#issuecomment-7585203660) and [Tester checkpoint](https://github.com/yildizib/codomain/issues/46#issuecomment-7585209879) verified closed on exact accepted source. Developer reports no required application CI. [PO acceptance](https://github.com/yildizib/codomain/issues/46#issuecomment-7585212850) authorizes metadata-only final freeze, PR integration to develop and scoped cleanup; source changes would reopen gates.

2026-12-10 · Progress: 10 / 10 leaf tasks complete. [PR #47](https://github.com/yildizib/codomain/pull/47) merged at `1453e53b7bc23e6b86c8f32df6ffcfcdc31c883a`, tree identical to approved delivery head `c2c4c0af6583428433016d87b412851afb62733f`. [Issue #46 closure and cleanup](https://github.com/yildizib/codomain/issues/46#issuecomment-7585279782) verified. Raw evidence and verified bundle archived in `/private/tmp/codomain-f014-archive-c2c4c0a/` (temporary local storage). Dedicated worktree and local/remote task branches removed; unrelated F-004 preserved.

## Developer evidence

Build, lint and format passed; sequential full package 36 PASS, zero failures, one opt-in real ClamAV skip. Targeted c8 seven cases passed; reproducible changed executable AST-start mapping 91/112 (81.25%). Exact synthetic DNS proof, populated migration, real dashboard/MCP request/unavailable paths, entitlement recheck, proof-first global uniqueness, Pending/nonserving and removed tombstone were exercised. Existing same-site platform HTTP served the same bytes before and after attachment, with approvals and selected version unchanged. Static Compose validation published only Caddy 80/443. External DNS/HTTPS and provider/payment processes remain separate.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | ADR-0015; exact `a92979c` compatible. Scoped custom-domain request and proof, with activation separate. |
| Accepted commit and criterion results | `a92979c81f8ced0665cf23bbd8257f98c2f968da`; K1–K4 PASS, local synthetic scope. Build/lint/format PASS; 36 passed, 0 failed, 1 opt-in ClamAV skipped; targeted 7 PASS; 250/286 changed executable line coverage (87.41%). Application CI not defined or required by live branch policy. |
| Independent Tester and Reviewer reports | [Tester verified checkpoint](https://github.com/yildizib/codomain/issues/46#issuecomment-7585209879), [Reviewer and Architect assessment](https://github.com/yildizib/codomain/issues/46#issuecomment-7585203660); local report directories `/private/tmp/codomain-f014-tester-evidence`, `/private/tmp/codomain-f014-review-evidence`, `/private/tmp/codomain-f014-evidence`. |
| Product Owner decision, rationale and closure | [ACCEPT](https://github.com/yildizib/codomain/issues/46#issuecomment-7585212850): exact proof and paid-access boundary produce unique nonserving Pending attachment without disrupting existing publication. No actual external DNS, TLS, provider purchase or activation claimed. [Integration and scoped cleanup verified](https://github.com/yildizib/codomain/issues/46#issuecomment-7585279782). |
