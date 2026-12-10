# ADR 0002: Site versions and hostname state

**Status:** Accepted

## Context

A site may have several platform or custom hostnames. Customers expect the same site version on its online addresses and can take an individual address offline.

## Options considered

- Keep separate version histories per hostname or keep a shared site history with individual hostname availability.

## Decision

Keep one domain record per fully qualified hostname and associate it with the owning site and account. Hostname source determines provisioning and quota rules. Immutable versions and their shared history belong to the site. Publishing or rolling back changes the site version for its online hostnames together. Taking one address offline preserves its domain record, versions and other publications. Later site updates leave that address offline. A failed publication or rollback preserves the previous live version. Commit state changes and their transition history together.

## Consequences

The first platform hostname uses the same site and version boundaries as later custom hostnames. Site-wide retention must protect live content. [ADR 0010](0010-site-version-retention.md) defines how an older selected version affects the 50-version retention target. [ADR 0007](0007-mcp-upload-and-dashboard-approval.md) requires fresh approval when the affected hostname set changes. [ADR 0013](0013-account-domain-administration.md) defines administratively controlled domain state and terminal removal without hostname reassignment.

[ADR 0015](0015-existing-custom-domain-proof-and-pending-attachment.md) defines ownership-proof requests and verified Pending custom hostname attachment without changing the approved target set.

[ADR 0017](0017-custom-certificates-and-linked-publication.md) defines how a certificate-ready Pending custom address joins the shared version only after fresh publication approval.
