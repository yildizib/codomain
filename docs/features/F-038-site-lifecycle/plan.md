# F-038 · T05.02 — Site lifecycle

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #120](https://github.com/yildizib/codomain/issues/120)

Follow the [site lifecycle baseline](../../product.md#4-sites-names-and-addresses) and [transaction and recovery rules](../../architecture.md). Extend the hostname claims and capacity lock from F-037. Keep owner identity and mutation receipts server-side. Dashboard actions enter the shared use case; MCP wiring belongs to F-040.

- Preserve site identity, content, usage and publication on address changes. Hold the former address for two hours, allow the same site to revert in that window, and count only successful non-reversions against the rolling daily limit. Offer five explicit alternatives for unavailable addresses.
- Trash releases a capacity slot but retains the canonical address, name and content for seven days. Restore atomically with the capacity check, return offline, and keep previously issued links invalid.
- Permanent deletion begins at expiry or on explicit Dashboard confirmation of the canonical subdomain. Commit access denial and a pending deletion record together. Remove retained content only once independent recovery storage has protected the record.
- Verify lifecycle boundaries and races with PostgreSQL, the Dashboard with Android Chrome, and the delivery candidate with fixed-head CI. Recheck actual hosting and link resolution in Phase 09.
