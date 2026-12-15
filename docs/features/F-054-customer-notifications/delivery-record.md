# F-054 · T10.02 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md)

- Started [#169](https://github.com/yildizib/codomain/issues/169) / `codomain-zgo` from verified `develop` at `92d6e61ebc59290bfdb8a49ce0efd303152f1ba0`.
- The first slice adds persisted channel preferences, an owner-scoped inbox and private site activity. Unread counts and messages share a snapshot; deletion leaves a tombstone until expiry. The Worker prepares durable traffic crossings transactionally and signals the account after commit. The Dashboard refreshes its inbox after reconnect.
- Disposable PostgreSQL run `codomain-check-22c1d95dea844c0eaed0a997734b250c` passed deduplication, ownership, read/delete, expiry, optional warning suppression and mandatory exhaustion delivery. The same run verified the traffic accounting regressions and cleanup. Email and automatic MCP delivery remain open.
- Automatic traffic notices now attach to MCP tool results as structured data. Active credential ownership is rechecked before PostgreSQL claims the latest notice at each threshold at most once per credential and UTC day. Explicit `usage_report` keeps returning the complete applicable report and does not consume the automatic claims. Disposable run `codomain-check-917f4ccfad104c66a0c9f732b42bea37` verified concurrent and repeated claims, separate credentials, tenant isolation, UTC rollover and cleanup.
