# F-059 · T11.04 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [#179](https://github.com/yildizib/codomain/issues/179)

- Started on `feat/179-restrict-owner-exports` from verified `develop` at `b2249373aa3ee47f3fa1348328680ae3e1b1de60`. Beads: `codomain-yr5`.
- Added the English/Turkish administrator form and an authenticated, same-origin endpoint for account and site export restrictions. The mutation rechecks the administrator, locks the verified owner and any selected owned site, and records the reason and actual actor in the same transaction as the export-policy change. The API/administrator panel targeted run passed 19 tests, including invalid requests, non-admin cookies, cross-origin denial, and missing targets. Typecheck and documentation links passed. The real two-site archive and regeneration race checks remain open.
- Direct tests exercised account-wide expiry, site-scoped invalidation, same-transaction audit and localized form submission. The full suite passed 358 tests; 40/42 changed executable production lines were covered (95.24%). The build, typecheck and formatting checks passed.
