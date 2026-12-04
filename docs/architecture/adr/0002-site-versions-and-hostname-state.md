# ADR 0002: Site versions and hostname state

**Status:** Accepted

## Context

A site may have several platform or custom hostnames. Customers expect the same site version on its online addresses and can take an individual address offline.

## Options considered

- Keep separate version histories per hostname or keep a shared site history with individual hostname availability.

## Decision

Keep one domain record per fully qualified hostname and associate it with the owning site and account. Hostname source determines provisioning and quota rules. Immutable versions and their shared history belong to the site. Publishing or rolling back changes the site version for its online hostnames together. Taking one address offline preserves its domain record, versions and other publications. Later site updates leave that address offline. A failed publication or rollback preserves the previous live version. Commit state changes and their transition history together.

## Consequences

The first platform hostname uses the same site and version boundaries as later custom hostnames. Site-wide retention must protect live content. The treatment of an older live version at the 50-version boundary remains open. [ADR 0007](0007-mcp-upload-and-dashboard-approval.md) requires fresh approval when the affected hostname set changes.
