# Delivery record · F-003

**Item:** Platform subdomains · **Phase:** 1 · **Status:** Tamamlandı
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-1) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Store unique full hostnames and associate them with the owning site and account. | [Independent test](test-06105cd.md) · 06105cd | PASS |
| K2 | Allocate against the account allowance transactionally across competing requests. | [Independent test](test-06105cd.md) · 06105cd | PASS |
| K3 | Expose name choice, generated suggestions and availability through dashboard and MCP. | [Independent test](test-06105cd.md) · 06105cd | PASS |
| K4 | Race allocation across channels for one remaining slot and for the same hostname. | [Independent test](test-06105cd.md) · 06105cd | PASS |

## Current handoff

2026-12-04 · 8 / 8 leaf tasks complete. The PO accepted 06105cd9b5714559357851a999c333b121ada522. The Developer owns merge and cleanup on [PR 23](https://github.com/yildizib/codomain/pull/23).

## Final acceptance

| Record | Result |
| --- | --- |
| Candidate | `06105cd9b5714559357851a999c333b121ada522` |
| K1–K4 | [Independent test](test-06105cd.md) passed. Both channels supported new or existing owned sites and preserved quota, unique hostnames and transaction boundaries under races. |
| Architecture and review | [Exact-candidate review](review-06105cd.md) includes architecture approval, named tests and changed-line coverage of 330/332 executable lines. |
| TLS evidence | A real Caddy instance and local CA exercised eligible and denied names on [020f5ee](test-020f5ee.md). Tester and Reviewer confirmed the TLS sources were identical in the accepted candidate. |
| PO decision | Accepted for the feature contract and local TLS permission boundary. Public DNS, public CA issuance and VPS reachability remain open Phase 1 exit evidence. |
