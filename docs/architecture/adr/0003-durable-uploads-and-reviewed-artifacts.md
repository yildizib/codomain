# ADR 0003: Durable uploads and reviewed artifacts

**Status:** Accepted

## Context

An accepted upload must survive a restart and resume on another MCP instance. Scanned preview bytes, approved bytes and published bytes must agree.

## Options considered

- Accept an upload before durable storage or acknowledge it after persisting its bytes and committing the operation and job.
- Serve preview from a mutable working area or from the sealed artifact used by publication.

## Decision

MCP owns upload acceptance and transfer. Persist files in private quarantine before committing the upload operation and its processing job together. An identical retry returns the original operation. Reuse of the same request key with different input conflicts.

Workers claim jobs with `FOR UPDATE SKIP LOCKED`, commit a time-limited lease before processing and check lease ownership when completing work. An expired lease can be reclaimed. Stale workers and retries cannot create duplicate version or publication effects.

Validate paths and content boundaries and scan every file with ClamAV. Failed or incomplete scans prevent preview. Persist clean sealed content before storing its preview reference. Serve the sealed artifact on an origin isolated from dashboard credentials through an expiring, revocable preview. Require explicit human approval for the reviewed artifact and specific action before creating the immutable version and publishing it.

## Consequences

Files and database records have an ordered handoff. A durable reference can only identify bytes already persisted. Worker leases and product state are tracked separately. [ADR 0007](0007-mcp-upload-and-dashboard-approval.md) defines the production transport, Codex handoff and binding to the affected hostnames.

[ADR 0016](0016-durable-domain-purchase-and-reconciliation.md) reuses the lease ownership contract for separate registrar work; a reclaimed lease must reconcile an already marked purchase rather than repeat an external charge.
