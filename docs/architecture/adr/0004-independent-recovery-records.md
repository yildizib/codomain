# ADR-0004 — Independent deletion and security records

**Status:** Accepted (2026-12-15)

**Context.** Restoring an older backup must not revive deleted data or obsolete access (K11).

**Decision.** Changes commit a pending entry with the business transaction; the Worker then appends it to independent recovery storage. Restore applies current entries before any access. A storage outage does not delay enforcement.

**Not chosen.** Append before commit, which would let a storage outage block revocation and could leave entries for changes that never happened. Records only inside the database backup, which a restore would roll back.

**Consequences.** A pending change can be lost with the server, so pending state is visible. The append backlog needs monitoring. Physical deletion waits for protection.

See [backup and recovery](../../architecture.md#10-backup-and-recovery).
