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

Codex requests publication for a ready sealed artifact and opens the returned dashboard link. The authenticated owner sees the exact site, action, artifact and affected hostnames and explicitly confirms. A subsequent protected MCP call applies the confirmation and returns the saved result. Refreshing the dashboard, retrying an identical request, or applying concurrently does not create a second publication effect.

An approval for artifact A and hostname set H is valid when the confirmed action, owner, artifact digest and current hostname set still match. If the request refers to artifact B or the current set becomes H and J, the customer must approve the new request. Invalid ownership, credentials, pending or denied decisions, and expired approvals prevent new publication effects. Failed application preserves the previous live version.

## Architecture and sequencing

Make approval and publication idempotent for the exact sealed content and record each transition. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md)

The [upload and approval contract](../../architecture/adr/0007-mcp-upload-and-dashboard-approval.md) and [platform TLS contract](../../architecture/adr/0008-platform-hostname-certificates.md) govern this delivery.

The Architect recommends keeping the dashboard decision and the protected MCP application separate. The application compares the stored binding with current state and consumes the confirmation in the same transaction as version, publication and history. Caddy routes the exact live hostname to a private Web content listener that serves the selected sealed version. Domain allocation determines certificate eligibility. Publication state determines whether content is visible. The Product Owner accepted this use of the existing ADRs.

Use the operation ID returned by MCP upload finalization to find the ready sealed artifact under the account and site ownership checks. Protect the dashboard decision with host-scoped sessions, framing denial, and a current expiry check when writing the transition. Record approval and publication transitions with previous and new state, actor, source and time in the same transaction as the state change. The existing [access and activity contract](../../architecture/adr/0006-shared-access-rules-and-activity.md) covers this work.

The local candidate can verify the real Codex flow and compare the review and live-route hashes through Caddy HTTPS using a trusted test CA. Public DNS, public CA issuance and separate-host ingress remain open until an authorized test domain and external VPS are available. Keep the external evidence explicit in the delivery record.

The Product Owner approved a supplemental check on a loopback test hostname based on the Architect's recommendation. Verify the normal TLS chain and served hashes on the frozen candidate. The platform allocation and routing contracts in ADR-0008 remain in force. The public DNS-01 attempt received NXDOMAIN. T10 tracks public issuance and separate-host ingress evidence once an authorized target is available.

The supplied development PEM pair supports an independent local browser run on the same hostname. Verify the SAN, served leaf and scoped trust, then compare the published HTML and CSS with the sealed manifest and preview. Record ordinary browser trust behavior and the conditions of the browser run alongside the result.

[GitHub issue #28](https://github.com/yildizib/codomain/issues/28)
