# F-042 · T07.01 — Shared draft leases

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #133](https://github.com/yildizib/codomain/issues/133)

Follow the [editing rules](../../product.md#one-writer-per-site) and the [transaction lock order](../../architecture.md#typeorm-and-concurrency). Content owns the lease and draft guards. MCP and the Dashboard compose Content with existing site ownership, credential authority and activity recording. Serialize conflicting edits on the current draft row; do not introduce a second authorization store or hold a database transaction while an operation processes.

- Create a distinct server-issued work-session identity even for assistants sharing a token. Bind it to the issuing token, and guard every write with the current draft ID, observed revision and lease identity. For example, a heartbeat by the current holder before expiry renews the deadline; a heartbeat with the previous lease identity after replacement does not.
- Renew for holder activity only; `CODOMAIN_DRAFT_LEASE_SECONDS` defaults to 900 seconds. Read-only access by other assistants must not renew the holder's lease. A new draft invalidates the old lease.
- Make forced release a confirmed and recorded owner action. Cancel processing or let only the selected operation finish under its original deadline. Expiry permits only the already-processing operation to finish. Reject further effects on revoked authority and grant the next lease only after the previous operation is terminal or has timed out.
- Verify races and late arrival using independent PostgreSQL transactions, token-bound MCP calls and Android owner actions. Use explicit processing fixtures until F-043 and F-044 supply manifest and upload execution.
