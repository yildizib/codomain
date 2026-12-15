# F-039 · T06.01 — Authenticate assistants

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #124](https://github.com/yildizib/codomain/issues/124)

Follow the [approved credential and transport behavior](../../product.md#11-customer-dashboard-and-mcp) and [capability boundaries](../../architecture.md). Identity owns hashed credentials and account-scoped admission. Operations owns issuance replay. The Dashboard manages credentials; MCP authenticates every request with a bearer credential. Tool operations and client-specific prompts are delivered in the next two tasks.

Verify concurrent admission, secret-free replay, expiry, disable/reactivate/revoke, and password independence on disposable services. Verify HTTPS Streamable HTTP initialization and tool discovery, plaintext denial, and the owner journey on Android Chrome. Require fixed-head CI and the project changed-line threshold.
