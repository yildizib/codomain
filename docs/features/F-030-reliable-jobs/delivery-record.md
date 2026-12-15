# F-030 · T03.03 — Delivery

## Current handoff note

2026-12-15 · [Issue #94](https://github.com/yildizib/codomain/issues/94), base `5d84faf5703120a97c3af60f3047916cd303b094`. Local fault scenarios passed with real PostgreSQL and Redis. Fixed-candidate CI and final acceptance are pending.

## Final acceptance

Pending.

## Verification and resource disposition

- A TypeORM transaction rollback left neither the operation nor its dispatch record. Injected interruptions before enqueue and after enqueue recovered as one BullMQ job with the stable operation ID.
- Concurrent PostgreSQL updates allowed one worker to claim the operation. A NestJS/BullMQ fixture processor recorded success before acknowledgement; it skipped an uncertain operation that had already performed its external effect. This is the reference workload; the Worker does not expose a new customer operation.
- A queued operation survived an ordinary Redis restart. PostgreSQL still marked it pending, and no duplicate dispatch occurred. No Redis restore was used.
- The local Compose project ran only PostgreSQL and Redis. The integration process exited, and its labeled containers, networks and volumes were verified absent. Pinned shared images and tools were retained.
