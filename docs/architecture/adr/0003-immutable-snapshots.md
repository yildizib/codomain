# ADR-0003 — Immutable snapshots and private resolution

**Status:** Accepted (2026-12-15)

**Context.** A reviewed preview must be exactly what is published, and restrictions must apply at once.

**Decision.** Publishing selects a captured snapshot. A private resolver maps each host and path to a permitted snapshot before Caddy serves verified bytes.

**Not chosen.** Writing to a live directory; regenerating proxy configuration per change.

**Consequences.** Publish and rollback are pointer changes. The resolver is on every visitor request, and byte metering must still be proven (T03.05).

See [publication](../../architecture.md#6-publication-and-rollback) and [delivery](../../architecture.md#7-static-delivery-and-traffic).
