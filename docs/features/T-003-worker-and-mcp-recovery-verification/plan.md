# T-003 · Worker and MCP recovery verification

[Phase 5 register](../../TASKS.md#phase-5) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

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

## Acceptance scenario

After lease takeover the former owner cannot complete the job. Identical retries on a second MCP instance produce one version and one publication effect.

## Architecture and sequencing

Test the lease and retry behavior implemented in the upload and scan path using one fixed candidate. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md)
