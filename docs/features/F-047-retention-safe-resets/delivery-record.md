# F-047 · T08.02 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #148](https://github.com/yildizib/codomain/issues/148)

Beads `codomain-d32`; branch `feat/148-retention-safe-resets` is based on verified `develop` at `5da75db731cc3060e3ab05f1b4f72cad62d7ad74`. Rolling retention and version lifecycle work is in progress.

## Current handoff note

0/2 leaf tasks accepted. The candidate implements rolling retention, a durable version sequence, Dashboard-only trash/restore/purge, and a shared guarded reset. Development run `codomain-check-9239e229ca74493ca1631e84f79a7eb0` verified rolling limits 2 and 50, live and target protection, rollback, blob reference safety, monotonic numbering, MCP reset decisions, Dashboard save-and-reset, and version trash/restore/purge. Cleanup passed. Fixed-head CI and Android are pending.
