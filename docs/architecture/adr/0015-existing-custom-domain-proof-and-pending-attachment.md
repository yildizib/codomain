# ADR 0015: Existing custom domain proof and pending attachment

**Status:** Accepted

## Context

F-014 connects an already owned domain or subdomain to an existing customer site. [ADR 0002](0002-site-versions-and-hostname-state.md) defines one allocated hostname per fully qualified name and site-wide versions; [ADR 0013](0013-account-domain-administration.md) retains globally reserved hostname tombstones upon removal. An unverified claim must not reserve another person's hostname indefinitely. [ADR 0008](0008-platform-hostname-certificates.md) covers only platform certificates, and [ADR 0009](0009-approved-rollback-and-publication-outcomes.md) protects the exact approved set of eligible hostnames.

## Options considered

- Reserve a domain immediately on submission or create an account-private onboarding request and allocate only after successful DNS proof. Immediate reservation simplifies the state model but permits an unverified claim to block the legitimate owner. Separate requests preserve the existing uniqueness and tombstone contract for verified allocations.
- Treat paid access as a customer declaration or enforce an operator-assigned entitlement. A persisted entitlement enforced by the shared service avoids self-granting paid access without prematurely implementing a payment provider.
- Activate a hostname after DNS proof or attach it in a nonserving state until HTTPS and explicit publication approval are ready. Pending attachment preserves existing service and the approved hostname set.

## Decision

### Authorization and entitlement

Web and MCP expose the same onboarding operations to verified Active owners of an existing site, with the existing dashboard same-origin mutation policy and MCP credential validation. The service authorizes the authenticated account, not an account identifier supplied by the customer. Store a custom-domain entitlement per account in PostgreSQL, false by default for existing and new accounts. The trusted operator may grant or revoke entitlement through a documented database administration procedure; customer-facing operations, registration and MCP cannot grant it. Entitlement is checked on creation and verification/promotion alongside account status and ownership, including transactional revalidation. This is an access boundary, not payment processing or proof of payment. Revocation blocks new onboarding and promotion, not existing live publication state. Payment collection, billing integration and pricing are separate decisions.

### Requests and DNS proof

Persist account/site-owned requests independently of allocated `domains`. A request declares `custom_domain` or `custom_subdomain` as its source and whether the customer uses wildcard DNS routing; do not infer classification from hostname label count. Wildcard declaration is metadata only, not permission for wildcard hostnames, wildcard content service or wildcard certificates.

Use a single normalized, exact fully qualified hostname: lowercase DNS labels, optionally remove one trailing root dot, enforce valid ASCII label and total lengths, including the verification record name. Reject malformed hostnames, URLs, IP literals, wildcard hostnames, and names in the protected platform, preview and service namespaces. Do not claim a parent or sibling through proof of a different name. Keep request ownership and exact hostname/site/source/wildcard intent immutable. An identical request retry returns the existing request; a conflicting change within the same account/hostname request identity is rejected rather than silently rebinding the proof. Unverified requests do not own the name or prevent another account from creating a request. Global uniqueness and terminal tombstones apply to allocated domain records only.

Generate a random challenge unique to the request. Provide the exact TXT verification record name (`_codomain-verification.<full-hostname>`) and expected value. Verify equality with the complete TXT proof value for that exact name using a bounded deployment-configured DNS resolver. Never accept customer-supplied resolver addresses; do not probe an HTTP endpoint or modify external DNS. Missing, incorrect or unavailable DNS proof leaves the request Pending. Record suggestions for public ingress routing independently of the ownership proof: use deployment-configured A/AAAA target addresses for a declared domain/apex and a configured canonical CNAME target for a declared subdomain. If the applicable ingress configuration is absent, report that instruction as unavailable; do not invent a deployed target or suggest an apex CNAME. Routing advice is not a claim of routing or TLS readiness.

### Verified attachment and lifecycle

Do not hold a database transaction open for the DNS lookup. On successful proof, reacquire authorization and locks in account, site, request order; recheck entitlement, current identity/credential, site ownership, pending state and the same request/challenge before applying any changes. Insert the globally unique hostname into `domains` with the declared custom source, wildcard flag, verified timestamp and **Pending** state; atomically mark the request Verified and link its domain identifier, and append the domain's initial state history. Uniqueness arbitrates concurrent promotion of the same normalized hostname; a conflict does not expose another account's ownership or identifier. A concurrent or later retry of an already completed request returns the same linked result after authorization, without another allocation or transition. Track request creation and successful promotion in owner-private history/typed activity within the committing transaction; do not place the challenge value in the activity history.

A Pending allocated custom hostname has demonstrated control but has not been approved for serving. Do not create or change an online publication, the site's current version or any existing hostname upon verification. Before F-016, no actor, including Super Admin, may activate a custom domain; owner/administrator deactivation and owner removal remain subject to ADR 0013. Include allocated Pending custom domains in the appropriate independent administration counts, not unverified requests or Removed tombstones. They do not consume platform-subdomain quota. Existing platform lifecycle remains unchanged.

Restrict current live routing, TLS permission and publication eligibility to the platform contract; a pending custom hostname must neither serve content nor enter a current publication approval target set. F-016 owns custom TLS readiness and an explicitly approved online transition, including fresh dashboard approval for a changed target set. F-015 owns registrar integration, purchase reconciliation and automated DNS. Neither is implemented by this decision.

## Contract examples

- `Shop.customer.example.` normalizes to `shop.customer.example`. A matching TXT proof for that full host may promote its paid, authorized request into one Pending domain. A proof for `customer.example`, a different challenge, or a missing answer does not promote it.
- `*.customer.example`, `https://shop.customer.example/path` and a protected platform hostname are rejected as requests. A declaration of wildcard DNS routing does not alter this rule.
- Two authorized accounts may submit a claim for the same unallocated name. Neither reserves it before proof. At most one can allocate it successfully; a Removed allocation remains unavailable to both.
- A customer connecting B to a site already serving A sees B pending after submission and after successful proof; A keeps serving the selected version and the existing approval target set does not change. A denied, failed or replayed verification cannot change A. An administrator cannot activate B under F-014.

## Consequences

The shared access boundary gains an entitlement and the hostname lifecycle gains proof-first request and verified pending allocation states. Ownership proof is independent from routing instructions, certificate readiness and publication approval. Local acceptance can verify behavior with synthetic DNS without any external domain operation. Actual DNS/provider and publicly trusted custom HTTPS evidence remain separate deployment/release responsibilities; this decision does not establish that a custom address is serving.

[ADR 0016](0016-durable-domain-purchase-and-reconciliation.md) extends Pending attachment with authoritative purchase provenance and introduces a shared normalized-hostname coordination boundary for proof promotion and authorized purchase reservation; unverified claims still do not reserve names.

[ADR 0017](0017-custom-certificates-and-linked-publication.md) defines the separate custom HTTPS readiness and approved online transition.
