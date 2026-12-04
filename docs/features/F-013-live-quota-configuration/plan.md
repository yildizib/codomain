# F-013 · Live quota configuration

[Phase 3 register](../../TASKS.md#phase-3) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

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

An instance reconnecting after a missed update sees the current quota. At the new limit concurrent allocations cannot bypass enforcement.

## Architecture and sequencing

Use database transactions for the allocation limit and recover missed notifications by reloading the setting. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

**Open before implementation:** PO decides how a reduced allowance affects existing over-quota accounts.
