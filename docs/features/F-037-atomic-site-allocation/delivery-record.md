# F-037 · T05.01 — Delivery

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #117](https://github.com/yildizib/codomain/issues/117)

Planning and domain validation began on `feat/117-atomic-site-allocation` from verified `develop` at `eeae5fed26357ce0c924332826cf08d16ce22345`. Phase 05 acceptance depends on Phase 04.
The branch was rebased onto `4e2e22c3e40898d5dc32dbea0f7de56d88a0fd78`, which records Phase 04 acceptance.

## Configuration

`CODOMAIN_SITE_SUFFIX` controls the host suffix shown by site creation (local default `codomain.test`). Creation reserves `panel` and the configured panel host label if it is under the same suffix. `CODOMAIN_RESERVED_SITE_LABELS` accepts extra comma-separated mandatory deployment labels. The baseline protects mandatory reservations without enumerating a universal list. Site creation does not publish a site.

## Verification

- Disposable run `codomain-check-b9800408ffc5461893f583a59d09ae84` passed PostgreSQL hostname and last-slot races, duplicate replay, eligibility, rollback and customer identity regressions. Cleanup verified.
- In run `codomain-check-2a0143010952411ba8943709bc2aa07e`, Android Chrome `159.0.8154.58` on an Android 17 Pixel 10a emulator passed verified-owner site creation, reserved address denial, five available alternatives, explicit selection and the offline result. Identity regressions passed afterward. Docker cleanup and emulator removal were verified.
- The local suite passed 114 tests and covered 184 of 218 changed executable production lines (84.40366972477064%). Build, typecheck, lint, formatting, contracts, dependencies, boundaries and links passed. A separate single-agent review checked ownership, CSRF, receipt and capacity lock order, uniqueness constraints and transaction rollback.

## Acceptance and cleanup

- [PR #119](https://github.com/yildizib/codomain/pull/119) merged as `dcb9d2210cd4e7b53e64bcb1b774c8b3ebac3f38` from fixed head `5cc02e638baefa1bb8a89561590549dda832f334`. [All four required checks](https://github.com/yildizib/codomain/actions/runs/49565036807) passed.
- The squash tree matched the delivered head. Local `develop` was fast-forwarded; the implementation worktree and matching refs were removed.
