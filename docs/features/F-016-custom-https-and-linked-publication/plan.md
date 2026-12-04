# F-016 · Custom HTTPS and linked publication

[Phase 4 register](../../TASKS.md#phase-4) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer serving several HTTPS addresses. **Delivery owner:** Developer. **Prerequisites:** F-008, F-014, F-015.

## Outcome

Support customer-supplied certificates and SSL purchases. Verify shared publication and rollback on two HTTPS addresses, including a previously disabled address.

## Acceptance

These local criteria contribute to K9–K10 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Agree SSL provider, wildcard coverage and approval behavior when hostname membership changes. |
| K2 | Support customer certificates without an extra SSL fee and fulfill purchased certificates. |
| K3 | Serve eligible addresses through Caddy and coordinate shared live versions with per-address status. |
| K4 | Publish and roll back across two HTTPS hosts, then repeat with one offline and verify both certificate paths. |

## Acceptance scenario

Valid customer-supplied and purchased certificates each serve the intended hostname. An invalid or mismatched certificate leaves existing live hosts operational.

## Architecture and sequencing

Recover customer HTTPS material with the site in T-006. Coordinate readiness and scope changes with F-014. [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md)

**Open before implementation:** PO confirms SSL provider, wildcard coverage and whether changed publication scope requires fresh approval.
