# F-003 · Platform subdomains

[Phase 1 register](../../TASKS.md#phase-1) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Active customer. **Delivery owner:** Developer. **Prerequisites:** F-001, F-002.

## Outcome

Allocate a chosen or suggested subdomain from dashboard or MCP. Store one domain record per full hostname. Verify uniqueness and the default allowance of five under concurrent allocation.

## Acceptance

These local criteria contribute to K1, K7 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Store unique full hostnames and associate them with the owning site and account. |
| K2 | Allocate against the account allowance transactionally across competing requests. |
| K3 | Expose name choice, generated suggestions and availability through dashboard and MCP. |
| K4 | Race allocation across channels for one remaining slot and for the same hostname. |

## Acceptance scenario

At four allocated subdomains, two concurrent requests for the final slot can produce only one allocation. Two accounts requesting the same available name cannot both acquire it.

## Architecture and sequencing

Share a single transactional allocation rule across both channels. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)
