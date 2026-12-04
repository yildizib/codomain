# F-014 · Connect existing domains

[Phase 4 register](../../TASKS.md#phase-4) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer connecting an owned hostname. **Delivery owner:** Developer. **Prerequisites:** F-003, F-008.

## Outcome

Connect a customer-owned domain or subdomain to an existing site. Show DNS record and target, capture wildcard routing and verify ownership.

## Acceptance

These local criteria contribute to K9 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Capture domain source, ownership, paid access and declared wildcard routing. |
| K2 | Provide the DNS record and target and verify control of the full hostname. |
| K3 | Attach a verified hostname to an existing site while preserving existing publications. |
| K4 | Exercise correct and missing DNS and verify pending onboarding leaves existing addresses serving. |

## Acceptance scenario

A customer following the supplied DNS instructions can demonstrate control. An unverified address remains pending and cannot start serving another site's content.

## Architecture and sequencing

Verify ownership before activation. Use F-016 for HTTPS readiness and shared publication evidence. [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md)

**Open before implementation:** PO and Architect settle wildcard DNS behavior and hostname-membership approval semantics with F-016 before activating linked addresses.
