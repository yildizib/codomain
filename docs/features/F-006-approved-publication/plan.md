# F-006 · Approved publication

[Phase 1 register](../../TASKS.md#phase-1) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer publishing a reviewed site. **Delivery owner:** Developer. **Prerequisites:** F-005.

## Outcome

Bind explicit human approval to the action and reviewed content. Create an immutable version, publish it through Caddy and verify matching bytes at the customer's HTTPS address.

## Acceptance

These local criteria contribute to K1–K2, K13–K14 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Open the dashboard from Codex and obtain explicit confirmation from the signed-in owner for the action, target and sealed content. |
| K2 | Create the immutable version on approval and commit publication state and history. |
| K3 | Resolve the live hostname through Caddy to the selected durable version. |
| K4 | Compare preview and public HTTPS hashes and reject reuse of approval for changed content. |

## Acceptance scenario

After successful publication, the approved manifest matches the HTTPS response. A changed artifact cannot consume the earlier approval or replace a live version.

## Architecture and sequencing

Make approval and publication idempotent for the exact sealed content and record each transition. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md)

The [upload and approval contract](../../architecture/adr/0007-mcp-upload-and-dashboard-approval.md) and [platform TLS contract](../../architecture/adr/0008-platform-hostname-certificates.md) govern this delivery.
