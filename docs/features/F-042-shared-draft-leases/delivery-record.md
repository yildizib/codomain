# F-042 · T07.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #133](https://github.com/yildizib/codomain/issues/133)

Beads `codomain-405`; branch `feat/133-shared-draft-leases` from `develop` at `e202bead5eb9a69387b853317869cbc593fc1e6d`.

The candidate supplies token-bound MCP acquire, guarded read, heartbeat and release, plus confirmed Dashboard force release. Draft identity, revision and lease identity are checked under PostgreSQL locks; credential revocation and site trash invalidate the corresponding lease.

- [Implementation PR #134](https://github.com/yildizib/codomain/pull/134) merged at `ea4dc913eeec6a6fd6a1eef64423fc7f2acc9c16`. Tree equality with tested head `b59595fc5616633f8216d18fde193c673438feb5` verified; all four [fixed-head CI jobs](https://github.com/yildizib/codomain/actions/runs/49599119384) passed.
- Build, types, lint, formatting, boundaries, generated contracts, documentation links and whitespace passed. The full suite passed 136 tests and covered 182/206 changed executable production lines (88.3495%). A separate single-agent verification pass ran 11 targeted tests.
- Fixed-head run `codomain-check-67b6a3870fde41cc82eeadae20d6588b` passed with disposable PostgreSQL, Redis and TLS. Android Chrome `159.0.8154.58` confirmed force release; a separate TLS client rejected a late heartbeat, and the next work session acquired a different lease. Two contenders sharing one token yielded one writer. Tests also rejected a foreign token and a force-release request without valid CSRF.
- Separate PostgreSQL connections verified holder renewal, expiry, processing deadlines, exact-operation completion, cancellation, revocation, transaction rollback, unchanged revision on rejection, and draft rotation. Processing used fixtures; actual file transfer and scanner evidence follows in F-043 and F-044.
- Disposable services and the run-owned emulator were stopped and verified absent. Matching local and remote implementation refs were removed after verifying the merge, and local `develop` was fast-forwarded.
