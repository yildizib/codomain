# F-040 · T06.02 — MCP site tools and operation status

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #126](https://github.com/yildizib/codomain/issues/126)

Use the [approved MCP authority](../../product.md#11-customer-dashboard-and-mcp) and [reliable dispatch rules](../../architecture.md#8-background-work-and-events). Use the Sites capability for discovery, create, address changes and trash. API and MCP compose the same use cases with their own authenticated actor context. Dashboard-only restoration and purge stay unavailable through MCP.

Authenticate each request, recheck the credential and owner before mutations and replays, and scope operation records to the effective account and token. Apply account, token, site-creation and concurrency limits. Fast mutations return their result directly; scoped operation status exposes recorded progress and cancellation only where supported. Do not expose internal delivery jobs.

Verify named discovery, other-owner denial, concurrent address and final capacity, replay versus conflicting input, rate-limit and `Retry-After` behavior, scoped status and cancellation, and reconnect behavior. Use disposable PostgreSQL/Redis/TLS, Android for the Dashboard, separate single-agent verification, and fixed-head CI.
