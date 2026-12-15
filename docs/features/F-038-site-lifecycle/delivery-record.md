# F-038 · T05.02 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md)

- Issue #120; Beads `codomain-4hh`; branch `feat/120-site-lifecycle` based on verified `develop` after F-037 acceptance PR #121.

## Implementation

- Address changes retain the site and draft IDs and the publication state. The previous canonical claim becomes a time-limited reservation for that site. Usage stores the default/override policy independently of Sites; successful non-reversions alone count in the rolling window.
- Trashing releases one slot and increments the site's link generation. Restoring checks the original deadline and reacquires capacity in the same transaction, returning the existing draft and address offline. Future draft and preview delivery must bind links to the site ID and current generation.
- Permanent deletion first records pending protection and ends access and restoration. The Worker verifies its recovery-store mount, writes an immutable independent deletion record, then removes the draft, site and releasable claims. The disposable Compose stack uses a dedicated ledger volume; production recovery and backup rehearsal are later work.

## Verification

- Local build, typecheck, lint, formatting, boundaries, generated contracts, dependency audit, documentation and whitespace checks passed. The application suite passed 120 tests; 283 of 323 changed executable production lines were covered (87.61609907120743%).
- [All four required CI jobs](https://github.com/yildizib/codomain/actions/runs/49575085108) passed on `48cff7cc3fb1ad0e0408a8523f26c22bb342da6c`. The disposable PostgreSQL job proved owner isolation, claim and capacity races, retained draft and publication state, reversion, rolling limits, expiry, unavailable recovery storage and protected deletion. The fixed-head local verification pass repeated the targeted REST, lifecycle, Dashboard and migration tests (10 tests) and found no dependency advisories.
- Android Chrome `159.0.8154.58` on an Android 17 Pixel 10a emulator passed owner rename and reversion, trash, offline restore, incorrect confirmation denial and permanent deletion. Disposable run `codomain-check-d3611979e35e4f42ab87a9bdbc2ea715` also passed PostgreSQL, site allocation and customer regressions and verified cleanup. The run started at `473a591c0bd4752614600d2e89bb7612d42403b3`; the forward runtime and up migration match the accepted head, whose only later change adds a tested rollback guard for link generation.
- Android was the only client in scope. Actual visitor, draft and preview resolution, including stale links and old hostnames, remains a Phase 09 serving check.

## Acceptance and cleanup

- [PR #122](https://github.com/yildizib/codomain/pull/122) was squash-merged into `develop` as `3e967809c6b1f2a203a8c0f9683d86173f37f5e2`. The squash tree matched the accepted head. Local `develop` was fast-forwarded and the matching implementation branch refs were removed. The run-owned Android emulator and disposable Docker resources were removed.
