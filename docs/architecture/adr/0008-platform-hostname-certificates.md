# ADR 0008: Platform hostname certificates

**Status:** Accepted

## Context

[ADR 0004](0004-private-services-and-persistent-deployment.md) makes Caddy the public ingress and preserves its HTTPS data across deployments. Codomain allocates platform subdomains dynamically and needs publicly trusted HTTPS for each eligible hostname.

## Options considered

- Use one wildcard certificate with DNS validation or manage certificates per eligible hostname using ACME.
- Trigger issuance from the server's authoritative hostname state or let any incoming hostname trigger issuance.

## Decision

Caddy manages and renews one public ACME certificate per allocated, active Codomain platform hostname. The PostgreSQL hostname record is authoritative. Check the exact normalized hostname, allocation state and platform source through a private Caddy-to-Web permission boundary. A missing, removed, inactive or non-platform record and an unavailable check all deny on-demand issuance. Keep the permission route private and support an indexed lookup by exact hostname. Fixed Codomain service hostnames use explicit ingress configuration.

Use public DNS and the existing Caddy listener ports for ACME validation. Reconcile eligible names with certificate management when allocation changes. Keep application routing independently dependent on the current hostname state so a cached certificate never grants access to an offline or removed publication. Preserve ACME account data, certificates and private keys on Caddy's external data volume. Wildcard and customer-domain certificate provisioning are deferred.

## Consequences

No wildcard DNS credential is needed for the platform MVP. First issuance depends on DNS, ACME availability and the CA's rate limits. T-002 checks Caddy ingress and persistent TLS storage. F-003 and F-006 exercise an eligible hostname over HTTPS and confirm an unallocated name cannot trigger issuance. See [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https) and [Caddy on-demand TLS permission](https://caddyserver.com/docs/caddyfile/options#on-demand-tls).

[ADR 0015](0015-existing-custom-domain-proof-and-pending-attachment.md) keeps verified custom hostnames Pending and ineligible for current TLS permission and live service until F-016.

[ADR 0017](0017-custom-certificates-and-linked-publication.md) extends certificate handling for exact customer domains via validated custom material; platform and preview on-demand issuance checks remain unchanged.
