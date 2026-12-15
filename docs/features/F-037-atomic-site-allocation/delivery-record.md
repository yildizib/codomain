# F-037 · T05.01 — Delivery

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #117](https://github.com/yildizib/codomain/issues/117)

Planning and domain validation began on `feat/117-atomic-site-allocation` from verified `develop` at `eeae5fed26357ce0c924332826cf08d16ce22345`. Phase 05 acceptance depends on Phase 04.
The branch was rebased onto `4e2e22c3e40898d5dc32dbea0f7de56d88a0fd78`, which records Phase 04 acceptance.

## Configuration

`CODOMAIN_SITE_SUFFIX` controls the host suffix shown by site creation (local default `codomain.test`). Creation reserves `panel` and the configured panel host label if it is under the same suffix. `CODOMAIN_RESERVED_SITE_LABELS` accepts extra comma-separated mandatory deployment labels. The baseline protects mandatory reservations without enumerating a universal list. Site creation does not publish a site.

## Verification in progress

- Disposable run `codomain-check-10d3293d2dcf47f68a931c00551c05e2` passed concurrent PostgreSQL hostname and last-slot allocations, owner eligibility and rollback with no orphan records. The later Caddy start failed because the Docker host could not mount the temporary worktree path. Cleanup was verified; Android and full regression evidence are still pending.
