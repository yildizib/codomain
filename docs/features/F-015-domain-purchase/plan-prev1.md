# F-015 · Domain purchase

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 4 register](../../TASKS-prev1.md#phase-4) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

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

**PO decision (2026-12-10):** Select Cloudflare Registrar for documented domain-keyed registration, account/domain read-only reconciliation and DNS record management. Separate explicit purchase authorization (quoted cost/term and customer registrant data) from existing entitlement. No recurring charges, blanket payment consent, general payment platform, live purchase or live DNS mutation in local development. The durable original intent is reconciled after uncertainty before any further purchase; a successful provider registration attaches one Pending domain and routes through a recoverable, non-destructive operation. Existing F-014 domain ownership and publications must not change.

Local implementation and independent deterministic provider-contract verification are in scope. Cloudflare's sandbox does not create real DNS zones; actual external sandbox access and real provider/traffic verification remain explicit environment/authorization gates, not presumed evidence. F-016 TLS/activation stays separate. [Registrar API](https://developers.cloudflare.com/api/registrar/registrations/) · [Registrar sandbox](https://developers.cloudflare.com/api/resources/registrar_sandbox/) · [DNS records API](https://developers.cloudflare.com/api/dns/records/) · [Issue #48](https://github.com/yildizib/codomain/issues/48).

[ADR-0016](../../architecture/adr/0016-durable-domain-purchase-and-reconciliation.md) settles first-slice terms: standard .com/.net one-year, nonpremium, no auto-renew; immutable owner/site/registrant/quoted currency and cost authorization; key replay mismatch rejected; shared hostname coordination with F-014; committed one-time dispatch marker; read-only reconciliation of uncertain outcomes and stale worker leases; no blind retry. Provider success is retained even if local attachment conflicts. Exactly one Pending linked domain and recoverable exact-record routing; no serving or existing approval mutation. Local default disabled and synthetic provider fixtures only. K4 includes restart after response loss, competing claims and routing retry after registration. Real provider charge/ownership and public DNS are not proven by the local candidate.

Local delivery is tracked in [issue #48](https://github.com/yildizib/codomain/issues/48). The remaining original feature requirement, an authorized real provider operating environment with actual registration and DNS evidence, is tracked in [issue #49](https://github.com/yildizib/codomain/issues/49). The loopback-only implementation does not enable real provider operations; F-015 and dependent F-016 are not considered complete from local evidence alone.

2026-12-10 sequencing decision: local F-015 is accepted for dependent local F-016 work. Actual provider operating gate [#49](https://github.com/yildizib/codomain/issues/49#issuecomment-7586286820) remains open for Phase 5 final acceptance, not required to start local development; no real purchase or external PASS is claimed.

2026-12-12 · PO accepts an isolated, credential-free contract harness for #49 under ADR-0016. No application wiring, provider calls, account persistence or ability to submit an external order. Use only mocked transport and documented public contract fixtures. The independent Tester verifies both criteria locally after Reviewer and before any applicable CI:

| Criterion | Required synthetic evidence |
|---|---|
| K49a | Check and read-only reconciliation stay on explicitly selected sandbox or production **paths in the mock only**. Canonical domain/account binding is used; returned links do not change mode, and uncertain, conflicting or stale replies remain unresolved. |
| K49b | Mock traces show one create for accepted 201/202 and no blind repeated create on timeout/lost outcome; premium/repriced requests cannot dispatch through the harness. Missing or conflicting zone/record evidence never produces routing-ready. |

The credentialed sandbox capture, live price limit, proof of registrant/charge, and actual DNS remain open. Public sources: [registration](https://developers.cloudflare.com/api/registrar/registrations/methods/create/), [sandbox](https://developers.cloudflare.com/api/registrar-sandbox/registrations/), and [DNS](https://developers.cloudflare.com/api/dns/records/methods/list/).
