# Delivery record · F-005

**Item:** Scanning and preview · **Phase:** 1 · **Status:** Tamamlandı
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-1) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Claim work under a lease and validate paths, boundaries and every ClamAV result. | [Tester](test-5496aa7.md) · 5496aa7 | PASS |
| K2 | Persist clean sealed content and its manifest before exposing a preview reference. | [Tester](test-5496aa7.md) · 5496aa7 | PASS |
| K3 | Serve a time-limited revocable preview on an isolated origin through Caddy. | [Tester](test-5496aa7.md) · 5496aa7 | PASS |
| K4 | Exercise clean, incomplete and failed scans plus expired and revoked preview links. | [Tester](test-5496aa7.md) · 5496aa7 | PASS |

## Current handoff

2026-12-05 · 7 / 7 leaf tasks complete. The Product Owner accepted 5496aa7f63c1be1688a5f0ff2c76a71caedc80b4. The Developer owns the final merge and cleanup for [PR 27](https://github.com/yildizib/codomain/pull/27) and [issue 26](https://github.com/yildizib/codomain/issues/26). The user requested a pause immediately after this delivery. On explicit resume, verify develop and read the [F-006 plan](../F-006-approved-publication/plan-prev1.md). Public DNS, public CA and VPS verification remain open. Preserve the older dirty F-004 channels worktree.

## Final acceptance

The PO accepted 5496aa7. All four local criteria passed in the [independent Tester report](test-5496aa7.md). The [Reviewer report](review-5496aa7.md) includes the Architect's assessment of the same revision and no outstanding blockers. Eleven developer tests passed with real ClamAV and local Caddy. The Tester verified that stale-attempt cleanup preserves committed content, including after a simulated lost commit acknowledgement. The preview serving path enforced expiry and revocation for HTML and assets. Chrome verified the worker restriction; certificate verification was checked separately. The earlier [test](test-c0a9421.md) and [review](review-c0a9421.md) are retained.
