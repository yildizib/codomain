# F-013 · Live quota configuration

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 3 register](../../TASKS-prev1.md#phase-3) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Super Admin changing the free allowance. **Delivery owner:** Developer. **Prerequisites:** F-003, F-012.

## Outcome

Let Super Admin save the default allowance with an audit entry. Verify startup load, in-memory reads, refresh after notification, reconnect recovery and concurrent enforcement.

## Acceptance

These local criteria contribute to K7–K8 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Resolve reduced-quota behavior and store the setting and audit entry in one transaction. |
| K2 | Load settings at startup, subscribe to committed updates and reload on reconnection. |
| K3 | Use the shared allowance in concurrent dashboard and MCP allocations. |
| K4 | Change the quota with a disconnected instance, reconnect and race allocations at the boundary. |

## Acceptance scenario

An instance reconnecting after a missed update sees the current quota. At the new limit, concurrent dashboard and MCP allocations enforce the same authoritative setting. Lowering the allowance preserves existing Active and Inactive allocations, live content, retained versions and status. New allocations are refused while the account count is at or above the current setting. Zero permits no new allocations; terminally Removed domains release a slot while their names remain reserved. Raising the allowance permits additional allocation up to the new limit.

## Architecture and sequencing

The Architect recommended and Product Owner accepted preserving the existing PostgreSQL setting, nonnegative integer representation and initial value of five. A current verified Active Super Admin uses the same-origin dashboard to change it; actual changes commit the old/new value, actor, timestamp and notification in the same transaction. Same-value submission changes nothing. Use the existing account/session then setting lock order and preserve transactional allocation regardless of cache.

Web and MCP listen before initial load, refresh from PostgreSQL after committed notifications and reload when their listener reconnects. In-memory settings are advisory, with unavailable state visible rather than an invented fallback. An existing MCP subdomain check can report the advisory allowance without changing availability semantics or adding a tool. A valid database transaction remains authoritative during disconnect and concurrency. Keep prior nondefault settings when migrating.

[ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md) · [ADR-0013](../../architecture/adr/0013-account-domain-administration.md) · [ADR-0014](../../architecture/adr/0014-live-quota-configuration.md) · [Issue #44](https://github.com/yildizib/codomain/issues/44)
