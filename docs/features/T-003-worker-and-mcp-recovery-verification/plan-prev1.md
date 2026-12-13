# T-003 · Worker and MCP recovery verification

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 5 register](../../TASKS-prev1.md#phase-5) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Release tester. **Delivery owner:** Tester. **Prerequisites:** F-004, F-005, F-006, F-008.

## Outcome

Exercise a change of MCP instance, Worker interruption, expired lease takeover and stale completion. Verify accepted work resumes with one resulting version and publication.

## Acceptance

These local criteria contribute to K11, K13 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Prepare a fixed candidate with two MCP instances, competing workers and an accepted upload. |
| K2 | Resume the operation through the second MCP instance and compare its identity and state. |
| K3 | Interrupt a lease holder, reclaim its job and attempt stale completion. |
| K4 | Reconcile durable bytes, job records, versions and publication effects after restart and retry. |

The independent Tester produces K1–K4 evidence after Reviewer clearance and before any applicable CI, using isolated local PostgreSQL, two MCP instances, competing Workers, ClamAV and locally trusted Caddy HTTPS. No criterion is reserved for CI. Verify the executed build against the fixed Git source; record the app and database restart actions and then independently read the persistent records and compare the bytes. Preserve separate fixture failures and report any criterion with missing provenance as UNKNOWN.

## Acceptance scenario

After lease takeover the former owner cannot complete the job. Identical retries on a second MCP instance produce one version and one publication effect.

## Architecture and sequencing

Test the lease and retry behavior implemented in the upload and scan path using one fixed candidate. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md)

2026-12-10 PO/Mimar decision: existing ADRs cover the local test; F-006 local acceptance unblocks T-003. Fixed integrated post-F016 source, isolated PostgreSQL, two real MCP processes, two Workers, genuine accepted benign upload through existing channel and scanner, trusted local Caddy. Verify exact identity/bytes and the documented lease ownership behavior without forcing Ready or seeding sealed artifacts; owner dashboard decision and publication retries across connections, separate durable record/hash readbacks after restart. Existing tests are references, not joined-run proof. Actual VPS reboot/clean host/public ingress remain separate Phase 5 gates. [Issue #55](https://github.com/yildizib/codomain/issues/55).
