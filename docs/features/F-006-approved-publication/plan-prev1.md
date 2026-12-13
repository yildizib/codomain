# F-006 · Approved publication

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 1 register](../../TASKS-prev1.md#phase-1) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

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

## Protected preview pilot · #72

[Issue #72](https://github.com/yildizib/codomain/issues/72) adds an opt-in pilot for the customer reviewing and publishing a sealed static site. The dashboard uses `codomain.ibrahimyildiz.dev`; protected preview uses `pv-<random>.codomain.ibrahimyildiz.dev`; live publication uses `<site>.codomain.ibrahimyildiz.dev`. If the customer selected a dashboard subdomain, use that label for new publication allocation; otherwise preserve default allocation behavior. Existing allocated hostnames remain unchanged. Preserve the existing separate-domain preview mode.

These supplemental criteria restate the pilot decisions; the specification and historical task IDs will be reconciled with the recovered handoff and reviewed by the Architect. Applicable checks are listed in the [project quality profile](../../quality-profile.md).

| ID | Required outcome | Evidence owner and stage |
| --- | --- | --- |
| K5 | A permitted customer can open the protected static preview over HTTPS and see its permitted linked CSS applied in a normal browser. Requests without valid preview authorization cannot access HTML or assets. Browser checks verify the approved static boundary, including handling of scripts and form submissions. | Independent Tester · isolated browser and Caddy fixture · before CI. |
| K6 | The dashboard, preview, and publication addresses route to their assigned surfaces. New publication respects the selected label or the existing default; allocated addresses and separate-domain preview retain their behavior. Certificate eligibility follows the approved host contract. | Independent Tester · isolated routing, database, and trusted TLS fixtures · before CI. |
| K7 | The approved preview and live HTML/CSS match the sealed artifact byte for byte. Changing the reviewed artifact cannot reuse the old approval or replace existing live content. | Independent Tester · sealed fixture and normal product entry points · before CI. |
| K8 | The pilot candidate includes working custom-hostname onboarding, customer certificate installation, and HTTPS publication without disrupting the existing platform publication. A controlled fixture supplies verified ownership. Unverified hostnames and invalid or mismatched certificates do not become eligible or replace working material. No customer public DNS verification is required to accept this pilot. | Independent Tester · controlled ownership fixture, dashboard, Caddy, and trusted customer certificate · before CI. Reuse [F-014](../F-014-connect-existing-domains/plan-prev1.md) and [F-016](../F-016-custom-https-and-linked-publication/plan-prev1.md) contracts. |
| K9 | Limit synthetic pilot signup to authorized participants, use a private recipient-restricted mail inbox, and preserve normal application and MCP authorization. | Independent Tester · private pilot verification and external T10. |

Public DNS, public CA issuance, and a separate client reaching the VPS remain F-006/T10 evidence. The local #72 candidate must pass its own gates before that pilot. Current application CI applicability must be verified against the fixed candidate and branch rules.

### Architecture decision

The PO accepted the Architect's recommendation in [ADR-0018](../../architecture/adr/0018-opt-in-static-platform-preview.md): keep the separate-domain mode as the default and add an opt-in static profile for the platform pilot. Issuing exact-name certificates meets the pilot's small-scale requirement without a DNS API credential. If the platform reaches the issuer's issuance limits, revisit the certificate strategy before expanding the pilot.

Route the exact dashboard host explicitly. Reserve valid `pv-<32 lowercase hex characters>` labels for preview on the platform base, and route preview and live/custom requests to their existing distinct private listeners. Use one namespace contract for routing, allocation, and certificate eligibility; preserve existing allocations and fail preflight on collisions. Use the selected label for new live allocations where applicable and retain the approval-to-artifact binding and the existing custom TLS lifecycle. See [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) and [ADR-0008](../../architecture/adr/0008-platform-hostname-certificates.md).

In the opt-in profile, serve only permitted sealed static content and apply the same browser restrictions to the new pilot live publication. Exchange the preview capability for a short-lived, host-bound cookie and redirect to a token-free URL. Prevent shared caching and disclosure in logs/referrers, and preserve dashboard and MCP authorization. Prove that missing, wrong-host, expired, or revoked access cannot read preview HTML or assets. These controls contribute to K5–K7; K8 uses the existing production ownership and customer certificate paths with a controlled fixture.

The same-commit architecture review found two deviations from this decision. For K6/K7, apply the opt-in profile to new platform publications only; an update or rollback must retain the existing persisted serving profile. For K6/K8, check the selected certificate material Caddy will load and stop pilot ingress on a reserved-name collision or if the check cannot establish the state. A database-only preflight cannot establish which filesystem material will be loaded. Prove both protections with populated-state regression checks.

The PO accepted the T29 recommendation for K5: keep the document's own preview origin in the CSP sandbox so a browser can send the host-only Strict preview cookie on authorized linked CSS requests. Retain the other sandbox and resource restrictions and server authorization on every file. Each preview origin is distinct from the service origin and other preview hosts. The dashboard and MCP share the service origin; preview, dashboard, and MCP keep separate authorization boundaries. The document no longer uses an opaque origin. Keep the cookie attributes and sealed bytes unchanged. Independent Chrome verification must show both applied CSS and continued denial of scripts, forms and unauthorized assets before accepting the correction.

### Public pilot delivery

On 2026-12-13 the user requested an operational pilot on the designated VPS and Codomain subdomains. The deployment Developer first confirms host identity, existing workloads, persistent storage, image provenance, and a viable rollback path. An independent Tester then uses an external client to verify dashboard access over publicly trusted HTTPS, protected preview access, and a published static site. The served preview and live HTML/CSS must match the sealed test artifact; failed authorization must not disclose it. Record the deployed image identity, candidate commit, TLS and routing evidence, and the observed outcome under F-006/T10. Use a synthetic pilot site and preserve existing workloads and data.

The pilot does not substitute for full clean-VPS recovery or provider acceptance. Pause deployment if host identity, non-disruptive placement, persistent data handling, or migration rollback cannot be established. Existing release and recovery requirements remain in [T-002](../T-002-production-deployment/plan-prev1.md) and [T-006](../T-006-clean-vps-recovery-verification/plan-prev1.md).

**TLS decision (2026-12-13):** Use free Let's Encrypt certificates managed by Caddy for the platform namespace only: the dashboard address and the protected preview and publication subdomains. Public acceptance requires a normally trusted Let's Encrypt certificate on each of the three pilot addresses. A wildcard DNS record provides resolution only; it does not require a wildcard certificate. The Architect will confirm issuance and renewal prerequisites and the supported challenge for the approved platform hosts.

**Custom domains:** Include working domain onboarding and customer-provided certificate installation in the deployed candidate. Keep platform automatic issuance separate from customer certificate installation; adding a custom hostname must not enroll it in the pilot's Let's Encrypt flow. The user deferred real public DNS verification for customer domains. Demonstrate functionality with a controlled fixture and keep the application's production ownership rules. Platform DNS and public Let's Encrypt verification remain required for F-006/T10. A real custom-site check will require a separately authorized hostname and certificate; external provider proof remains [F-016/T10 / #53](https://github.com/yildizib/codomain/issues/53).

The approved operational pilot gates dashboard access to designated participants and uses private recipient-restricted SMTP for synthetic enrollment. Normal application and MCP authorization remain in force. The operating scope is synthetic enrollment only. Independent private verification and external T10 provide the acceptance evidence. [Pilot acceptance](teslim-kaydi.md#f-006t28-public-pilot-acceptance)
