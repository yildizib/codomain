# F-042 · T07.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #133](https://github.com/yildizib/codomain/issues/133)

Beads `codomain-405`; branch `feat/133-shared-draft-leases` from `develop` at `e202bead5eb9a69387b853317869cbc593fc1e6d`.

The candidate supplies token-bound MCP acquire, guarded read, heartbeat and release, plus confirmed Dashboard force release. Draft identity, revision and lease identity are checked under PostgreSQL locks; credential revocation and site trash invalidate the corresponding lease.

Development run `codomain-check-bd95d6d1de1f43e7b2a9e0a892ade762` passed PostgreSQL processing fixtures, TLS MCP and Android Chrome force release. Disposable services were cleaned up. Fixed-head verification and CI are pending.
