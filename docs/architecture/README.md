# Codomain architecture

The [MVP plan](../PLAN.md) defines phase exits and acceptance. The [task register](../TASKS.md) tracks delivery. This document records component boundaries and the status of architecture decisions.

## Components and data flow

| Component | Responsibility |
| --- | --- |
| Caddy | Publishes TCP ports 80 and 443 for dashboard, MCP, HTTPS uploads, authorized previews and live sites. Manages platform certificates and loads validated custom certificate material. The administration interface stays private. |
| Web | NestJS process for the customer and Super Admin dashboards, dashboard password recovery and their operations. |
| MCP | NestJS process for assistant connections, authorization and durable upload acceptance. Another instance can continue an accepted operation. |
| Worker | NestJS process that claims durable jobs, validates files, invokes ClamAV and seals clean content for preview. |
| PostgreSQL | Account, site and hostname state, upload operations and leases, version references, publication state, transition history, activity observations and product configuration. One gated TypeORM migration job owns production schema changes. |
| Persistent storage | Private quarantine, sealed site content, PostgreSQL data, Caddy data and custom certificate material on fixed-name external volumes. |

Web, MCP and Worker run as separate NestJS entry points from one versioned application image. Caddy reaches Web and MCP on private networks. MCP writes quarantine files, the Worker reads quarantine and writes sealed artifacts, and Caddy has read-only access to content for previews and live sites. ClamAV is private to the scanning path. Caddy checks certificate eligibility through a private Web route.

1. Web manages customer access and MCP credentials. It uses the configured SMTP transport to deliver dashboard password reset links. PostgreSQL commits password replacement, reset token consumption and dashboard session invalidation together. Web and MCP share account, site and hostname rules. PostgreSQL enforces transactional hostname allocation and quota.
2. Codex starts the upload through MCP and sends bytes over authenticated HTTPS. MCP persists submitted files in quarantine before committing the accepted upload operation and Worker job together. The Worker validates and scans the files, then persists a sealed artifact before exposing its preview reference.
3. The customer reviews the artifact on an isolated, expiring and revocable preview. Separate-domain preview is the default; [ADR 0018](adr/0018-opt-in-static-platform-preview.md) defines an opt-in static preview and publication profile under the platform domain. An MCP request opens the approval flow in the authenticated dashboard, where the customer confirms the artifact, action and exact target set, including the retained version for rollback. Publication or rollback selects the site's immutable live version while each hostname retains independent online state. PostgreSQL records successful transitions and definitive application failures for owner-visible site history.
4. Web and MCP share per-site version retention. PostgreSQL tracks the latest 50 retained versions and preserves older versions that are selected or bound to an unresolved, unexpired rollback. Version removals remain in site history, and sealed content stays in persistent storage.
5. Caddy uses per-host ACME for allocated, active Codomain platform hostnames. The opt-in pilot uses Let's Encrypt for its platform dashboard, eligible previews and platform publications; customer certificates follow the separate installation path. Certificate eligibility and content access are checked independently.
6. On deployment, the application processes reuse their persistent storage. Off-VPS recovery restores PostgreSQL, files and HTTPS data from one validated backup set.
7. Web reads the customer activity timeline from PostgreSQL using the account bound to the dashboard session. The timeline reads existing state history and typed activity observations and remains available to verified Inactive customers.
8. Web authorizes administration using a current verified Active dashboard session and a persisted Super Admin role assigned by the trusted operator. Web and MCP share domain lifecycle rules. Domain removal is a terminal logical transition; the hostname remains reserved and content/history stay in persistent storage. Web aggregates recorded content bytes and independent counts from PostgreSQL without access to the quarantine filesystem.
9. Web and MCP load the free platform-subdomain allowance from PostgreSQL into advisory caches using committed notifications and reload on reconnection. Super Admin updates the setting and audit history in one transaction. Allocation always reads the locked database setting; lowering the quota never changes an existing hostname or publication.

10. Web and MCP share account-private existing custom-domain onboarding with an operator-assigned paid entitlement. DNS proof precedes hostname allocation; verified custom names are attached as Pending without changing existing publications or certificate eligibility. PostgreSQL enforces atomic promotion, uniqueness and history.

11. Web and MCP accept confirmed, owner-bound domain purchase intents. PostgreSQL durably queues and reserves authorized purchases; Worker reconciles the designated registrar by account and exact name, attaches a confirmed registration as Pending, then separately reconciles configured DNS records. Real registrar operations remain disabled pending separate deployment authorization.

12. The trusted HTTPS provisioning path validates owner-supplied or synthetic paid certificate material for one exact allocated hostname, stages immutable generations and reconciles Caddy through its private Unix socket. A ready Pending custom address joins only a fresh explicitly approved publication. All Online addresses share the site version while independently Offline addresses remain nonserving. Recovery validates selected HTTPS material together with PostgreSQL. Real SSL provider and public ingress evidence remain Phase 5 gates.
13. [ADR 0019](adr/0019-working-drafts-and-platform-deployment.md) defines the new platform flow. MCP durably accepts draft batches, Worker validates and seals a complete revision, and PostgreSQL advances the visible draft head after a clean scan. Deploying creates an immutable preview snapshot. An active customer's MCP token can publish that snapshot to the existing platform address. Caddy serves the exact panel, MCP and authenticated upload hostname with Let's Encrypt HTTPS. New customer routes use explicit HTTP with exact database authorization. The `.dev` HSTS preload blocks normal-browser release acceptance for HTTP-only routes. Existing routes follow the transition in ADR 0019.

## Decision index

| ADR | Title | Status |
| --- | --- | --- |
| [0001](adr/0001-application-runtime-and-postgresql.md) | Application runtime and PostgreSQL | Accepted |
| [0002](adr/0002-site-versions-and-hostname-state.md) | Site versions and hostname state | Accepted |
| [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md) | Durable uploads and reviewed artifacts | Accepted |
| [0004](adr/0004-private-services-and-persistent-deployment.md) | Private services and persistent deployment | Accepted |
| [0005](adr/0005-consistent-off-vps-recovery.md) | Consistent off-VPS recovery | Accepted |
| [0006](adr/0006-shared-access-rules-and-activity.md) | Shared access rules and activity | Accepted |
| [0007](adr/0007-mcp-upload-and-dashboard-approval.md) | MCP upload and dashboard approval | Accepted |
| [0008](adr/0008-platform-hostname-certificates.md) | Platform hostname certificates | Accepted |
| [0009](adr/0009-approved-rollback-and-publication-outcomes.md) | Approved rollback and publication outcomes | Accepted |
| [0010](adr/0010-site-version-retention.md) | Site version retention | Accepted |
| [0011](adr/0011-dashboard-password-recovery.md) | Dashboard password recovery | Accepted |
| [0012](adr/0012-account-private-activity-history.md) | Account-private activity history | Accepted |
| [0013](adr/0013-account-domain-administration.md) | Account and domain administration | Accepted |
| [0014](adr/0014-live-quota-configuration.md) | Live quota configuration | Accepted |
| [0015](adr/0015-existing-custom-domain-proof-and-pending-attachment.md) | Existing custom domain proof and pending attachment | Accepted |
| [0016](adr/0016-durable-domain-purchase-and-reconciliation.md) | Durable domain purchase and reconciliation | Accepted |
| [0017](adr/0017-custom-certificates-and-linked-publication.md) | Custom certificates and linked publication | Accepted |
| [0018](adr/0018-opt-in-static-platform-preview.md) | Opt-in static preview under the platform domain | Accepted |
| [0019](adr/0019-working-drafts-and-platform-deployment.md) | Working drafts and platform deployment | Accepted |

## Decisions by work group

| Work | ADRs |
| --- | --- |
| Architecture and production deployment (T-001, T-002) | [0001](adr/0001-application-runtime-and-postgresql.md), [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0004](adr/0004-private-services-and-persistent-deployment.md), [0006](adr/0006-shared-access-rules-and-activity.md), [0007](adr/0007-mcp-upload-and-dashboard-approval.md) and [0008](adr/0008-platform-hostname-certificates.md). T-001 also defines the boundaries in [0002](adr/0002-site-versions-and-hostname-state.md) and [0005](adr/0005-consistent-off-vps-recovery.md). |
| Account, credentials and platform hostname (F-001–F-003) | [0001](adr/0001-application-runtime-and-postgresql.md), [0002](adr/0002-site-versions-and-hostname-state.md), [0006](adr/0006-shared-access-rules-and-activity.md) and [0008](adr/0008-platform-hostname-certificates.md) |
| Upload, preview, first publication and process recovery (F-004–F-006, T-003) | [0001](adr/0001-application-runtime-and-postgresql.md), [0002](adr/0002-site-versions-and-hostname-state.md), [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0004](adr/0004-private-services-and-persistent-deployment.md), [0007](adr/0007-mcp-upload-and-dashboard-approval.md), [0008](adr/0008-platform-hostname-certificates.md) and [0018](adr/0018-opt-in-static-platform-preview.md) |
| Site status, updates and retention (F-007–F-009) | [0002](adr/0002-site-versions-and-hostname-state.md), [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0006](adr/0006-shared-access-rules-and-activity.md), [0009](adr/0009-approved-rollback-and-publication-outcomes.md) and [0010](adr/0010-site-version-retention.md) |
| Account recovery and permissions (F-010) | [0001](adr/0001-application-runtime-and-postgresql.md), [0002](adr/0002-site-versions-and-hostname-state.md), [0006](adr/0006-shared-access-rules-and-activity.md) and [0011](adr/0011-dashboard-password-recovery.md) |
| Customer activity (F-011) | [0006](adr/0006-shared-access-rules-and-activity.md), [0009](adr/0009-approved-rollback-and-publication-outcomes.md), [0010](adr/0010-site-version-retention.md) and [0012](adr/0012-account-private-activity-history.md) |
| Administration and quota (F-012–F-013) | [0001](adr/0001-application-runtime-and-postgresql.md), [0002](adr/0002-site-versions-and-hostname-state.md), [0006](adr/0006-shared-access-rules-and-activity.md), [0013](adr/0013-account-domain-administration.md), [0014](adr/0014-live-quota-configuration.md) |
| Custom domains and certificates (F-014–F-016) | [0002](adr/0002-site-versions-and-hostname-state.md), [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0004](adr/0004-private-services-and-persistent-deployment.md), [0005](adr/0005-consistent-off-vps-recovery.md), [0015](adr/0015-existing-custom-domain-proof-and-pending-attachment.md), [0016](adr/0016-durable-domain-purchase-and-reconciliation.md), [0017](adr/0017-custom-certificates-and-linked-publication.md) |
| Working drafts, platform deployment and panel setup (F-017–F-019) | [0019](adr/0019-working-drafts-and-platform-deployment.md) |
| Custom DNS proof and uploaded SSL (F-020) | [0015](adr/0015-existing-custom-domain-proof-and-pending-attachment.md), [0017](adr/0017-custom-certificates-and-linked-publication.md) and [0019](adr/0019-working-drafts-and-platform-deployment.md) |
| Historical off-VPS restore and release acceptance (T-005, T-006, T-004) | [0003](adr/0003-durable-uploads-and-reviewed-artifacts.md), [0004](adr/0004-private-services-and-persistent-deployment.md), [0005](adr/0005-consistent-off-vps-recovery.md) and [0017](adr/0017-custom-certificates-and-linked-publication.md). |
| Offsite checkpoint, clean VPS recovery and first general release (T-007, T-008, T-009) | [0005](adr/0005-consistent-off-vps-recovery.md) and [0019](adr/0019-working-drafts-and-platform-deployment.md). T-009 reviews the applicable decisions against the integrated candidate. |

## Decisions still open

| Before | Decision |
| --- | --- |
| T-007 (carried forward from T-005) | Off-VPS backup destination, retention, maximum data loss and recovery time. |
| Future history expiration | Agree an expiration policy before adding automatic deletion. [ADR 0012](adr/0012-account-private-activity-history.md) retains history without an automatic expiry for F-011. |
| Phase 5 release | Registrar and SSL provider operational access, actual purchase authorization, registrant privacy, payment fulfillment, public DNS and trusted HTTPS acceptance. [ADR 0016](adr/0016-durable-domain-purchase-and-reconciliation.md) and [ADR 0017](adr/0017-custom-certificates-and-linked-publication.md) establish the local synthetic contracts. |
| Public platform draft, preview and live rollout | Verify authoritative DNS at both customer hostname depths, panel Let's Encrypt issuance and renewal readiness, and customer HTTP route isolation. Normal-browser release acceptance is blocked by the `.dev` HSTS preload under [ADR 0019](adr/0019-working-drafts-and-platform-deployment.md). |

The [delivery plan](../PLAN-prev1.md#decisions-before-implementation) records the implementation gates.
