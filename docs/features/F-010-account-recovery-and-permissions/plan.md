# F-010 · Account recovery and permissions

[Phase 3 register](../../TASKS.md#phase-3) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer with a forgotten password or inactive account. **Delivery owner:** Developer. **Prerequisites:** F-001, F-002, F-008, F-009.

## Outcome

Deliver password reset and verify the active and inactive capability matrix, including existing tokens, dashboard read access and taking one publication offline.

## Acceptance

These local criteria contribute to K6 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Deliver the dashboard reset request and password replacement flow. |
| K2 | Enforce active and inactive access across dashboard commands and MCP authentication. |
| K3 | Preserve read access and the single-publication offline operation for inactive accounts. |
| K4 | Reset a password and exercise both account states including a token issued before deactivation. |

## Acceptance scenario

An inactive customer may sign in and close one publication. The same customer cannot restore it or use an existing MCP token. A password-reset request does not change account status.

## Architecture and sequencing

Apply the offline exception to one selected publication and enforce inactive state on existing tokens. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)
