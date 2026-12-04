# F-012 · Account and domain administration

[Phase 3 register](../../TASKS.md#phase-3) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Super Admin and active domain owner. **Delivery owner:** Developer. **Prerequisites:** F-003, F-009, F-010, F-011.

## Outcome

Show account status, domain counts by type, retained version count and disk usage. Support administrator account and domain activation controls and customer domain deactivation or removal through both channels. Record the actor.

## Acceptance

These local criteria contribute to K6, K8 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Define disk accounting and hostname reuse with the PO and aggregate per-account usage. |
| K2 | Deliver privileged account and domain activation controls with attributed history. |
| K3 | Deliver domain deactivation and removal for owners through dashboard and MCP. |
| K4 | Verify domain-type counts, retained versions, disk usage, access boundaries and deletion history. |

## Acceptance scenario

An authorized administrator can change one domain and identify the actor in history. A regular account cannot access the privileged controls or change a foreign domain.

## Architecture and sequencing

Use attributed transitions for domain administration and the agreed accounting rule for disk totals. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

**Open before implementation:** PO defines included disk usage and when a removed hostname becomes available again.
