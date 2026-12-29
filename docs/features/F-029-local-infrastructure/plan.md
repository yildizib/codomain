# F-029 · T03.02 — Isolated local infrastructure

[Issue #92](https://github.com/yildizib/codomain/issues/92) · `codomain-tep` · [Checklist](tasks.md) · [Delivery record](delivery-record.md)

Developers need a reproducible local stack without exposure of database, queues, scanning or mail to the host network. Apply the [runtime topology](../../architecture.md#1-runtime-topology), TypeORM-only persistence and [quality profile](../../quality-profile.md). No production deployment or mail relay is in scope.

| Criterion | Evidence                                                                                                                                                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1        | Compose starts PostgreSQL, Redis, Caddy, ClamAV and a capture-only SMTP server. Backend ports stay private; Caddy binds to loopback.                                                            |
| K2        | From an isolated project with empty volumes, TypeORM applies migrations without hand-written SQL and a subsequent run is safe.                                                                  |
| K3        | PostgreSQL, Redis and files survive ordinary restarts; readiness, shutdown, configuration validation and redacted output are verified. SMTP captures local test mail without an outbound route. |
