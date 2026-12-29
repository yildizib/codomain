# Architecture decisions

Components, responsibilities and data flow are described in the [V1 architecture](../architecture.md). This folder records why costly-to-reverse choices were made. An accepted record is not rewritten; a later record supersedes it and both link to each other.

| ADR                                              | Title                                               | Status                |
| ------------------------------------------------ | --------------------------------------------------- | --------------------- |
| [0001](adr/0001-shared-use-cases.md)             | Modular monolith with shared use cases              | Accepted (2026-12-15) |
| [0002](adr/0002-postgresql-authority.md)         | PostgreSQL authority and disposable execution state | Accepted (2026-12-15) |
| [0003](adr/0003-immutable-snapshots.md)          | Immutable snapshots and private resolution          | Accepted (2026-12-15) |
| [0004](adr/0004-independent-recovery-records.md) | Independent deletion and security records           | Accepted (2026-12-15) |
| [0005](adr/0005-domain-first-modules.md)         | Domain-first module boundaries                      | Accepted (2026-12-15) |
