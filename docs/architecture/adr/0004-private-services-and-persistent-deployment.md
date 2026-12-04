# ADR 0004: Private services and persistent deployment

**Status:** Accepted

## Context

The first VPS deployment must preserve accepted uploads, published content, database records and HTTPS data across image updates and container recreation.

## Options considered

- Expose ports for individual services or route all public application traffic through Caddy.
- Store state in container-managed deployment storage or mount fixed-name external volumes provisioned separately from the Compose lifecycle.

## Decision

Use Docker Compose with Caddy, PostgreSQL and ClamAV alongside the application processes. Publish only Caddy's TCP ports 80 and 443. Route dashboard, MCP, authorized preview and live traffic through Caddy. Scope private-network connections to service dependencies and keep Caddy administration private. Host SSH is a separate operations channel.

Use fixed-name external volumes for PostgreSQL, quarantine, sealed site content and Caddy data. Keep quarantine inaccessible to Caddy. Use read-only access on the content-serving path and enforce preview expiry and revocation there.

For production updates, check the expected volumes exist, use a pinned application image, wait for PostgreSQL readiness and run one migration job. Start the new application processes after the migration succeeds. Missing storage or a failed migration stops rollout.

## Consequences

Containers can be recreated with the same durable state. Network and mount restrictions apply to the effective production deployment. VPS loss requires the recovery contract in [ADR 0005](0005-consistent-off-vps-recovery.md). [ADR 0008](0008-platform-hostname-certificates.md) defines platform TLS issuance. Custom certificate provisioning remains open.
