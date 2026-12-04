# T-005 · Offsite backup and restore

[Phase 1 register](../../TASKS.md#phase-1) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Recovery operator. **Delivery owner:** Developer. **Prerequisites:** T-002, F-004, F-006.

## Outcome

Implement consistent encrypted off-VPS backup and restore. Exercise the first site and database on a clean host, including quarantine, sealed content, HTTPS data and manifest validation.

## Acceptance

These local criteria contribute to K15 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Agree the backup destination, retention, data-loss window and recovery time with the PO. |
| K2 | Quiesce writes and cleanup, drain active writers and encrypt a common database, files and TLS snapshot with a manifest. |
| K3 | Restore on a clean host using independently recoverable credentials and validate references before opening traffic. |
| K4 | Recover live content and pending work from offsite storage and reject a restore with a mismatched file. |

## Acceptance scenario

A clean VPS can restore the live site and resume a pending upload. A missing referenced artifact keeps traffic closed. Verify existing writes resume after the backup attempt.

## Architecture and sequencing

Capture one recovery point across the database, accepted content and TLS data. [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md)

**Open before implementation:** PO sets backup destination, retention, acceptable data loss and recovery time before choosing a schedule.
