# F-014 · Connect existing domains

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 4 register](../../TASKS-prev1.md#phase-4) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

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

A verified active customer with an operator-granted custom-domain entitlement starts an owned site request through dashboard or MCP. The request displays an exact-host DNS proof and configured routing record. Only matching proof allows a globally unique domain attachment to the selected owned site as Pending; it remains nonserving until separate TLS and approval work. Missing, wrong or unavailable DNS leaves the request pending; unverified requests do not reserve global hostnames. An existing platform publication keeps serving independently.

## Architecture and sequencing

The Architect and Product Owner accepted operator-managed custom-domain entitlement, default disabled. This delivers the paid-access boundary without payment collection or registrar integration. Explicit custom domain/subdomain choice, normalized exact hostname and wildcard routing declaration are captured per owned request. The declaration does not authorize wildcard serving or certificate issuance. Use deployment-controlled exact TXT proof and configured routing instructions for the requested hostname, distinguish unavailable configuration, and perform bounded DNS lookup outside the transaction. Recheck the current owner, proof and entitlement under lock before inserting the unique Pending domain and history.

Unverified claims are account-scoped; only successful proof reserves the actual domain name. Existing hostname ownership and terminal removal reservation remain protected. Admin cannot activate a custom Pending domain to serve content before the later explicit TLS and publication workflow. Affected existing hostname membership and previous approvals remain unchanged. F-015 purchase/provider and F-016 TLS/approval/serving acceptance remain separate.

[ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md) · [ADR-0015](../../architecture/adr/0015-existing-custom-domain-proof-and-pending-attachment.md) · [Issue #46](https://github.com/yildizib/codomain/issues/46)
