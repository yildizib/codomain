# F-038 · T05.02 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md)

- Issue #120; Beads `codomain-4hh`; branch `feat/120-site-lifecycle` based on verified `develop` after F-037 acceptance PR #121.

## Implementation

- Address changes retain the site and draft IDs and the publication state. The previous canonical claim becomes a time-limited reservation for that site. Usage stores the default/override policy independently of Sites; successful non-reversions alone count in the rolling window.
- Trashing releases one slot and increments the site's link generation. Restoring checks the original deadline and reacquires capacity in the same transaction, returning the existing draft and address offline. Future draft and preview delivery must bind links to the site ID and current generation.
- Permanent deletion first records pending protection and ends access and restoration. The Worker verifies its recovery-store mount, writes an immutable independent deletion record, then removes the draft, site and releasable claims. The disposable Compose stack uses a dedicated ledger volume; production recovery and backup rehearsal are later work.

## Verification

- Local build, typecheck, lint, formatting, boundaries, generated contracts, dependency audit, documentation and whitespace checks passed. The application suite passed 120 tests; 283 of 323 changed executable production lines were covered (87.61609907120743%).
- Disposable run `codomain-check-a7bc846b2b8b4c3c8f337ddec7610edd` passed the PostgreSQL lifecycle, ownership, rollback, concurrency and recovery tests before a locator failure in the temporary Android test fixture. Cleanup was verified.
- Android is the only client in scope. Fixed-head CI and final Android evidence are pending. Actual live, draft and preview delivery checks require the Phase 09 serving routes.
