# F-015 · Domain purchase

[Phase 4 register](../../TASKS.md#phase-4) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer buying a hostname. **Delivery owner:** Developer. **Prerequisites:** F-014.

## Outcome

Purchase a domain through the selected provider, register it to the customer and configure routing automatically.

## Acceptance

These local criteria contribute to K9 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Agree registrar integration and associate purchase intent with account and requested hostname. |
| K2 | Handle provider success, failure and uncertain outcomes before retrying purchase. |
| K3 | Register the purchased hostname and configure routing automatically. |
| K4 | Verify successful purchase, failed purchase and retry after provider success without duplicating the purchase. |

## Acceptance scenario

One confirmed purchase creates one account-owned hostname. When the provider outcome is uncertain, reconcile the original request before any new purchase.

## Architecture and sequencing

Reconcile the registrar result and reuse F-014 hostname ownership and routing contracts. [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md)

**Open before implementation:** PO selects the registrar and confirms provider support for purchase reconciliation and automatic DNS.
