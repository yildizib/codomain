# T-006 · Clean VPS recovery verification

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 5 register](../../TASKS-prev1.md#phase-5) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Release tester and operator. **Delivery owner:** Tester. **Prerequisites:** T-005, F-008, F-009, F-016.

## Outcome

Independently verify redeployment, restart, Caddy-only external ingress and clean-VPS restore using a custom HTTPS site, version history and a pending upload. Test missing or corrupt content before opening traffic.

## Acceptance

These local criteria contribute to K13–K15 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Prepare a custom HTTPS site, retained version, pending upload and independently available backup. |
| K2 | Exercise pinned upgrade, recreation and same-disk restart and verify storage and external port access. |
| K3 | Restore on a clean VPS without original disks and validate HTTPS, history, rollback and pending work. |
| K4 | Exercise missing and corrupt files and record that restore refuses to open traffic. |

## Acceptance scenario

A valid backup restores the expected site hash and pending work without old disks. A missing referenced file must keep ingress to the restored site closed.

## Architecture and sequencing

Use an external client and a clean host with independently recoverable credentials. [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md)
