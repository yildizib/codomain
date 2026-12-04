# Codomain architecture

The [MVP plan](../PLAN.md) defines phase exits and acceptance. The [task register](../TASKS.md) tracks delivery. This document records component boundaries and links to accepted architectural decisions.

## Components and data flow

| Component | Responsibility |
| --- | --- |
| Caddy | Public HTTP and HTTPS ingress for dashboard, MCP, authorized previews and live sites. The administration interface stays private. |
| Web | NestJS process for the customer and Super Admin dashboards and their operations. |
| MCP | NestJS process for assistant connections, authorization and durable upload acceptance. Another instance can continue an accepted operation. |
| Worker | NestJS process that claims durable jobs, validates files, invokes ClamAV and seals clean content for preview. |
| PostgreSQL | Account, site and hostname state, upload operations and leases, version references, publication state, transition history and product configuration. |
| Persistent storage | Private quarantine, sealed site content, PostgreSQL data and Caddy data on fixed-name external volumes. |

1. Web manages customer access and MCP credentials. Web and MCP share account, site and hostname rules. PostgreSQL enforces transactional hostname allocation and quota.
2. MCP persists submitted files in quarantine before committing the accepted upload operation and Worker job together. The Worker validates and scans the files, then persists a sealed artifact before exposing its preview reference.
3. The customer reviews the artifact on an isolated, expiring and revocable preview. Explicit approval binds the intended action to that artifact. Publication selects an immutable site version for eligible online hostnames. Each hostname retains independent online state.
4. On deployment, the application processes reuse their persistent storage. Off-VPS recovery restores PostgreSQL, files and HTTPS data from one validated backup set.

## Decision index

| ADR | Title | Status |
| --- | --- | --- |
| [0001](adr/0001-application-runtime-and-postgresql.md) | Application runtime and PostgreSQL | Accepted |
| [0002](adr/0002-site-versions-and-hostname-state.md) | Site versions and hostname state | Accepted |
| [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md) | Durable uploads and reviewed artifacts | Accepted |
| [0004](adr/0004-private-services-and-persistent-deployment.md) | Private services and persistent deployment | Accepted |
| [0005](adr/0005-consistent-off-vps-recovery.md) | Consistent off-VPS recovery | Accepted |
| [0006](adr/0006-shared-access-rules-and-activity.md) | Shared access rules and activity | Accepted |

## Decisions by work group

| Work | ADRs |
| --- | --- |
| Architecture and production deployment (T-001, T-002) | [0001](adr/0001-application-runtime-and-postgresql.md), [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0004](adr/0004-private-services-and-persistent-deployment.md) and [0006](adr/0006-shared-access-rules-and-activity.md). T-001 also defines the boundaries in [0002](adr/0002-site-versions-and-hostname-state.md) and [0005](adr/0005-consistent-off-vps-recovery.md). |
| Account, credentials and platform hostname (F-001–F-003) | [0001](adr/0001-application-runtime-and-postgresql.md), [0002](adr/0002-site-versions-and-hostname-state.md), [0006](adr/0006-shared-access-rules-and-activity.md) |
| Upload, preview, first publication and process recovery (F-004–F-006, T-003) | [0001](adr/0001-application-runtime-and-postgresql.md), [0002](adr/0002-site-versions-and-hostname-state.md), [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0004](adr/0004-private-services-and-persistent-deployment.md) |
| Site status, updates and retention (F-007–F-009) | [0002](adr/0002-site-versions-and-hostname-state.md), [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0006](adr/0006-shared-access-rules-and-activity.md) |
| Account recovery, activity, administration and quota (F-010–F-013) | [0001](adr/0001-application-runtime-and-postgresql.md), [0002](adr/0002-site-versions-and-hostname-state.md), [0006](adr/0006-shared-access-rules-and-activity.md) |
| Custom domains and certificates (F-014–F-016) | [0002](adr/0002-site-versions-and-hostname-state.md), [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0004](adr/0004-private-services-and-persistent-deployment.md), [0005](adr/0005-consistent-off-vps-recovery.md) |
| Off-VPS restore and release acceptance (T-005, T-006, T-004) | [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0004](adr/0004-private-services-and-persistent-deployment.md), [0005](adr/0005-consistent-off-vps-recovery.md). T-004 reviews all six decisions against the integrated candidate. |

## Decisions still open

| Before | Decision |
| --- | --- |
| T-002 | Production upload transport and file acceptance contract, target MCP client's human approval capability and platform certificate strategy. |
| T-005 | Off-VPS backup destination, retention, maximum data loss and recovery time. |
| F-009 | Counting, pruning and manual deletion rules for an older version that is still live. |
| F-011 through F-013 | History retention, disk accounting, hostname reuse and behavior after a reduction in the default quota. |
| F-014 through F-016 | Domain and SSL providers, wildcard support and whether a change to the affected hostname set requires renewed approval. |

The [delivery plan](../PLAN.md#decisions-before-implementation) records the implementation gates.
