# Delivery record · F-002

**Item:** MCP credentials · **Phase:** 1 · **Status:** Tamamlandı
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-1) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Issue, activate and revoke account-scoped credentials and reveal raw values only at issuance. | [Independent test](test-41dc7d6.md) · 41dc7d6 | PASS |
| K2 | Enforce active account, valid token and target ownership on each protected request. | [Independent test](test-41dc7d6.md) · 41dc7d6 | PASS |
| K3 | Expose token controls and Caddy connection instructions in the dashboard. | [Independent test](test-41dc7d6.md) · 41dc7d6 | PASS |
| K4 | Connect a client, revoke its token and verify subsequent calls and cross-account access are denied. | [Independent test](test-41dc7d6.md) · 41dc7d6 | PASS |

## Current handoff

2026-12-04 · 7 / 7 leaf tasks complete. The PO accepted 41dc7d6ab8b438cac45449606868313d6e2454c0. [PR 21](https://github.com/yildizib/codomain/pull/21) carries the implementation and reports to develop. The Developer owns merge and cleanup.

## Final acceptance

| Record | Result |
| --- | --- |
| Accepted candidate | `41dc7d6ab8b438cac45449606868313d6e2454c0` |
| K1–K4 | PASS. The [Tester](test-41dc7d6.md) verified token lifecycle, scope, instructions and the successful connection count with the SDK client through local Caddy and PostgreSQL. |
| Architecture and code review | [Reviewer report](review-41dc7d6.md) includes the Architect's approval, 178/178 changed executable lines and successful build, lint, format and test checks. |
| PO decision | Accepted. Revocation and account state take effect on subsequent requests, owner reads are isolated and only successful initialization records a connection. The earlier [test failure](test-102ff74.md) and [review](review-102ff74.md) are retained. Public deployment remains a later acceptance step. |
