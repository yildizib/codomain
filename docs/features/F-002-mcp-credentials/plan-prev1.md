# F-002 · MCP credentials

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 1 register](../../TASKS-prev1.md#phase-1) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer connecting an assistant. **Delivery owner:** Developer. **Prerequisites:** F-001.

## Outcome

Deliver MCP connection instructions and token issuance, activation and revocation. Reveal the raw token once. Enforce account status, token validity and resource ownership on protected requests through Caddy.

## Acceptance

These local criteria contribute to K1, K6, K14 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Issue, activate and revoke account-scoped credentials and reveal raw values only at issuance. |
| K2 | Enforce active account, valid token and target ownership on each protected request. |
| K3 | Expose token controls and Caddy connection instructions in the dashboard. |
| K4 | Connect a client, revoke its token and verify subsequent calls and cross-account access are denied. |

## Acceptance scenario

An active account can act on its own site through Caddy. A revoked token, inactive account or foreign site is denied without changing the resource.

## Architecture and sequencing

Capture authenticated connections when they occur and enforce the account boundary on every request. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

On 2026-12-04 the Architect and Product Owner agreed that issuance creates a pending credential. Explicit activation enables it, and revocation is terminal. Verified active owners manage their credentials through their dashboard sessions. Store only the digest and safe metadata. The MCP service checks the current token, account state and target ownership on every protected request, including after a client has connected. Use a minimal owned site record for the read path. F-003 supplies hostname allocation. Record authenticated connections and token transitions without exposing secret values. See the [MCP contract](../../architecture/adr/0007-mcp-upload-and-dashboard-approval.md) and [issue 20](https://github.com/yildizib/codomain/issues/20).
