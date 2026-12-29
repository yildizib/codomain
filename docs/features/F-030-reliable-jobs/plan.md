# F-030 · T03.03 — Reliable job execution

[Issue #94](https://github.com/yildizib/codomain/issues/94) · `codomain-dlu` · [Checklist](tasks.md) · [Evidence](delivery-record.md)

Keep business work and dispatch intent in PostgreSQL; use BullMQ only for execution. Follow the [reliable dispatch contract](../../architecture.md#reliable-dispatch), the [source boundaries](../../architecture.md#2-code-boundaries), and the [quality profile](../../quality-profile.md). No customer-facing mutation or irreversible effect is introduced in this foundation task.

| Criterion | Required evidence                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1        | A TypeORM transaction records the operation and dispatch intent together. Failure before commit leaves neither. Enqueue occurs after commit only.                                     |
| K2        | With real PostgreSQL and Redis, interruption before enqueue leaves work recoverable; interruption after enqueue and before recording dispatch uses the same BullMQ job ID.            |
| K3        | An atomic claim fences concurrent workers; persist outcomes before BullMQ acknowledgement. A claim interrupted after a possible effect is uncertain and must not be replayed blindly. |
| K4        | Verify Redis restart, resource cleanup and protection of unrelated volumes. Redis restore is not part of recovery.                                                                    |
