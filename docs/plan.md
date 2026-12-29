# Codomain — Master Plan

**V1 · Core Platform · 2026-12-14**

Codomain's first release must let a customer connect their own AI assistant, create a static site, share a fixed preview, continue editing and publish exactly what was approved. The customer must be able to recover a previous publication without losing newer work.

| Reference                                 | What it defines                                                                        |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| [Product specification](product.md)       | Customer behavior, defaults, restrictions and V1 acceptance scenarios                  |
| [Target architecture](architecture.md)    | Component boundaries, authoritative state, failure handling and technical verification |
| [Delivery phases](#4-delivery-phases)     | Implementation order, dependencies and evidence required to advance                    |
| [Decision register](#7-decision-register) | Stable references for delivery decisions D01–D26                                       |

**Current position:** The 261 Phase 00 decisions and amendments K01–K20 are recorded. The product specification, target architecture, [engineering guidance](../AGENTS.md) and D25 task workflow are written. Baseline review precedes task breakdown in Beads. Documented requirements do not constitute implementation, test results or release approval.

## 1. Product vision

Individuals, freelancers and small businesses should be able to publish a site by describing it to an assistant. A customer can say “Send my client a preview,” keep editing, then say “Publish the version they approved.” They should not need a server, Git workflow, deployment scripts or internal site IDs.

Use three outcomes to judge the delivery sequence:

1. **The first site is easy to publish.** A customer can register, choose an address and connect an AI assistant from a single setup prompt.
2. **The customer controls what visitors see.** Drafts, fixed previews and live versions have distinct lifecycles. Invalid edits, interrupted transfers and failed publication preserve the previous clean state.
3. **The platform is recoverable.** Operators can enforce limits, investigate failures, roll back a release and restore a clean server without reviving deleted content or repeating uncertain operations.

## 2. Product scope

| Deliverable         | V1 commitment                                                                                                                 | Primary phases |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Identity and access | Verified customer accounts, Google or password sign-in, sessions, email OTP, separate local Super Admin accounts and recovery | 04, 11         |
| Sites               | Atomic site and address allocation, lifecycle, ownership, reservations and per-account limits                                 | 05             |
| AI workflow         | Prompt-based setup for any MCP assistant, authenticated MCP tools and progress reporting                                      | 06–09, 13      |
| Content and review  | Safe upload, scanning, one shared draft, immutable versions, fixed previews, retention and rollback                           | 07–09          |
| Hosting             | Static delivery, HTTP platform addresses, redirects, SPA routing, indexing, SEO, traffic enforcement and analytics            | 08–10          |
| Customer control    | Responsive English and Turkish Dashboard, activity, preferences, notifications, exports and account deletion                  | 04–10          |
| Administration      | Setup, read-only support, enforcement, announcements, SMTP, maintenance and audit                                             | 04, 11         |
| Operations          | Health, controlled delivery, backup, recovery and release verification                                                        | 03, 12–14      |

Product defaults and authorization rules live in [product.md](product.md). The phase that introduces a capability also owns its permission checks, failure behavior and tests. Later integration phases complete the experience across features.

## 3. Release roadmap

### V1 — Core Platform

Deliver the [customer journey](product.md#1-the-customer-journey) on a single production VPS. Give one set of MCP connection details that any assistant can use. Before release, a scripted MCP client must connect to the release candidate and complete the journey, with an independent browser check.

Serve customer live, draft and preview sites over HTTP on an HTTP-compatible platform suffix. Serve the Dashboard, administration, REST, SSE and MCP over HTTPS on the panel origin. Customers submit static output; Codomain does not run customer builds, server-side application code or databases.

### V2 and later — Candidates outside V1

- **Domains and commerce:** custom domains, DNS ownership checks, customer certificates, custom-host serving, registrar purchases, subscriptions, billing and invoicing.
- **Advanced analysis:** visitor demographics, browser and device breakdowns, headless rendering, Lighthouse and Core Web Vitals.
- **Collaboration and integrations:** teams, organizations, granular token scopes, additional clients, webhooks and agency workflows.

These candidates do not block V1. Basic usage reporting and traffic limits are already in V1.

## 4. Delivery phases

Each phase links to its original task-register section. Phase dependencies are acceptance gates, not a requirement to serialize independent work. A task with "Start after" in the register may start on those conditions; its phase still closes only when its prerequisite phases are closed.

### Phase 00 — Product discovery and requirements

[Phase 00 tasks](tasks.md#phase-00--product-discovery-and-requirements)

**Outcome:** A single V1 scope with resolved business rules.
**Exit evidence:** Trace the [V1 scenarios](product.md#17-v1-acceptance-scenarios) to the responsible phases below. Record any later scope change against the affected requirement, test and phase rather than silently overriding the baseline.

### Phase 01 — System architecture and technical design

[Phase 01 tasks](tasks.md#phase-01--system-architecture-and-technical-design)

**Depends on:** 00. **Outcome:** An implementable design with clear ownership of state and failure recovery.
**Exit evidence**

- Walk through one upload, publication and restore. Identify the authoritative record, commit boundary and failure outcome at every step.
- Map the high-risk checks in [architecture verification](architecture.md#11-verification-and-release-gates) to phases 03, 07, 09 and 12. Record assumptions that still need runtime evidence.
- Confirm the contracts for REST, MCP, SSE and internal delivery. Record consequential departures from the agreed design with their rationale and approval.

**Design checks carried forward**

| Task   | Check                                                                                                                             |
| ------ | --------------------------------------------------------------------------------------------------------------------------------- |
| T03.03 | Isolation level, TypeORM lock support, operation claim expiry and takeover                                                        |
| T03.06 | Stable error codes, including missing-resource equivalence                                                                        |
| T04.01 | Rate limits for registration, password reset and verification resend; values pending owner confirmation before acceptance         |
| T07.02 | Staging-space admission; upload transfer wire form                                                                                |
| T07.03 | Revocation against final commit; cleanup against referenced uploads                                                               |
| T09.01 | Whether capture and publish are synchronous; save-and-rollback atomicity                                                          |
| T12.02 | Restore log and closed state outside the database; detection of lost ledger tail; database backup method without hand-written SQL |
| T12.03 | Switch-over and switch-back; version-number high-water mark                                                                       |
| T12.04 | Scoped replacement and rollback                                                                                                   |

### Phase 02 — Engineering standards and quality

[Phase 02 tasks](tasks.md#phase-02--engineering-standards-and-quality)

**Depends on:** 01. **Outcome:** Repository guidance and enforceable quality criteria before product implementation.
**Exit evidence**

- Define the changed-line coverage baseline, executable-line calculation and justified exclusions. Require at least 80% coverage of changed executable production lines and direct tests of critical behavior.
- **K19:** Set up GitHub Actions with the owner in the first phase 02 PR. Require a passing documentation build with link, anchor and whitespace checks plus basic security scans on PRs to `develop`. Record evidence and skipped checks. Apply D25 from this first PR.
- Review the product, architecture and standards together. After approval, derive the Beads dependency graph using [the delivery workflow](#6-delivery-and-agent-workflow).

### Phase 03 — Project foundation

[Phase 03 tasks](tasks.md#phase-03--project-foundation)

**Depends on:** 02. **Outcome:** Reproducible local development, independent builds and a tested path from a database commit to a Worker result.
**Exit evidence**

- Start from a clean checkout, migrate an empty database, build each app and restart the stack without losing persistent data. Demonstrate that development mail cannot reach customers.
- Verify automatic cleanup after successful, failed and cancelled test runs. Compare temporary paths and Docker resources before and after each run. Confirm that unrelated files, shared images and persistent development volumes survive.
- Show that a prohibited dependency or hand-written SQL fails the checks, including in migrations. Verify a legitimate TypeORM transaction passes.
- Complete T03.04 on the current layout first to establish the PostgreSQL/Redis verification baseline. Then adopt [D26](architecture/adr/0005-domain-first-modules.md) in T03.08: move existing reliable-job code to Operations, enforce the new dependency boundaries in CI and rerun the same fixture before introducing the first new product capability.
- With real PostgreSQL and Redis, interrupt dispatch after database commit and again after enqueue. Recover the job without duplicating its effect. Distinguish ordinary Redis restart from backup restoration.
- Establish the Caddy test harness for compressed transfers, partial responses, simultaneous requests and disconnects. Record what is measurable before committing to a metering design.

### Phase 04 — Identity and authentication

[Phase 04 tasks](tasks.md#phase-04--identity-and-authentication)

**Depends on:** 03. **Outcome:** The first complete feature across the browser, API, domain, database, email and Worker.

**Current client scope:** Android only. iOS, iPadOS and macOS client implementation and acceptance are deferred. Continue the server-side roadmap and run client acceptance scenarios on Android.
**Exit evidence**

- Demonstrate the reference flow through the browser, including an expired link, resend, password reset and immediate session invalidation. A password change must not revoke independent MCP credentials.
- Show that an unverified customer cannot enter the Dashboard or MCP, that Google linking cannot bypass ownership checks and that account data is isolated.
- Complete first setup with a one-time bootstrap token. Show that the wizard cannot grant general admin access, bootstrap stops after setup, and recovery works during SMTP failure.
- Record review of the reference feature, including transaction scope, secret handling, errors and meaningful integration tests.

### Phase 05 — Sites and platform domains

[Phase 05 tasks](tasks.md#phase-05--sites-and-platform-domains)

**Depends on:** 04. **Outcome:** A verified owner can create, rename, remove and restore a site at a valid platform address.
**Exit evidence**

- Race two connections for the same address and for the last account slot. Verify that only eligible requests succeed and no orphaned records remain.
- Exercise rename, reversion within two hours, trash, restore at capacity and early permanent deletion. Preserve address reservations and history as specified in [site lifecycle](product.md#4-sites-names-and-addresses).
- Demonstrate that restoration does not republish a site or revive old links. Recheck against real delivery in phase 09.

### Phase 06 — AI integration and MCP

[Phase 06 tasks](tasks.md#phase-06--ai-integration-and-mcp)

**Depends on:** 05. **Outcome:** Customers can connect their assistant and operate their own sites without copying internal IDs.
**Exit evidence**

- Verify prompt rendering and record connection, authentication and tool-discovery results with a scripted MCP client. Demonstrate finding an owned site by name and creating a site.
- Confirm that plaintext MCP requests, expired or revoked tokens, other owners' site IDs and panel-only actions are rejected. Replaying issuance never returns the secret.
- Test per-account, per-token and operation limits, `429` responses, `Retry-After` and replay of identical versus conflicting requests.

### Phase 07 — Content and drafts

[Phase 07 tasks](tasks.md#phase-07--content-and-drafts)

**Depends on:** 06. **Outcome:** An assistant can edit a shared draft safely, resume an upload and share a working link.
**Exit evidence**

- Submit a batch with multiple invalid paths, a hash mismatch and a rejected scan in separate tests. Confirm no partial publication, unintended storage charge or leaked staging file.
- Race two reservations for the last free bytes. Verify account-only storage by default and both checks when a site cap is configured. Verify that identical content cannot be discovered across accounts.
- At full quota, replace an equal-sized file with and without a surviving reference in trash. Race a reference change against commit and verify account and site totals independently.
- For fully deduplicated batches, test commit before and expiry at the five-minute boundary. Verify the processing clock starts at commit and retries never reset it.
- Disconnect, resume with the correct token, try a stale lease, release during processing and revoke during a scan. Check deadlines, final references and released reservations.
- Interrupt the Worker between writing verified bytes and updating the draft. Prove the last clean draft survives and cleanup cannot remove referenced content.

### Phase 08 — Versions and previews

[Phase 08 tasks](tasks.md#phase-08--versions-and-previews)

**Depends on:** 07. **Outcome:** A review link always identifies a fixed snapshot while the next draft evolves.
**Exit evidence**

- Edit the new draft while a client views the previous preview. Verify link stability, distinct content and permanent revocation of old draft links.
- Reuse an unchanged retained version on retry. Confirm a settings-only change creates a distinct version without duplicating file bytes.
- Exercise the minimum limit of two, the default of 50 and a reduction below current usage. Protect the live version, evict only eligible versions on successful capture and reject restoration at capacity.
- With V2 live and a limit of two, try saving new edits before resetting to V1. Verify no eviction, draft rotation or link change. Repeat for rollback in phase 09.
- Verify panel-only deletion and purge, correct reference cleanup and explicit confirmation before discarding unversioned edits.

### Phase 09 — Publication and hosting

[Phase 09 tasks](tasks.md#phase-09--publication-and-hosting)

**Depends on:** 08 and the metering work started in 03. **Outcome:** A customer can publish approved content and roll back without disrupting unfinished work.
**Exit evidence**

- Use a real assistant and browser to demonstrate draft → preview → continued editing → approved publication → rollback. Observe the public HTTP address and verify that management and MCP remain HTTPS-only.
- Interrupt before capture, after capture and at the live switch. Verify exactly which draft, preview, publication and retention changes survive each failure.
- Test wrong-case paths, missing assets, range requests, conditional requests, compression, cache behavior, rename, stale links, offline status and independent restrictions.
- With SPA enabled, distinguish a case-only mismatch (404) from an unknown navigation. In a warm browser cache, change bytes at the same URL, publish and roll back. Verify correct bytes, valid 304 responses for unchanged content and immutable caching only for verified hash URLs.
- **Metering gate:** measure actual outgoing content bytes under concurrency, partial transfers, disconnects and restarts. Show that an admitted download can finish across the cap while new requests are denied immediately. Delayed analytics or an authorization callback alone are insufficient.
- Verify independent, pooled and hybrid traffic policies, next-month changes, immediate top-ups, UTC rollover and restoration only when all blocks clear.

### Phase 10 — Customer Dashboard

[Phase 10 tasks](tasks.md#phase-10--customer-dashboard)

**Depends on:** 09. **Outcome:** A nontechnical customer can complete and understand the full workflow on mobile and desktop.
**Exit evidence**

- Skip, resume and restart onboarding. Verify that site status, version selection, traffic, storage, job outcomes and corrective actions agree across Dashboard and MCP.
- Check language selection, English fallback and notification preferences. Verify optional 80% and 90% warnings, mandatory 100% alerts and mandatory MCP notices at every threshold.
- Request an OTP-protected export during pending deletion. Verify owner-only downloads, scope, expiry, automatic removal and the permanent deletion deadline.
- Cancel owner deletion and verify sites remain offline, tokens inactive and old links invalid. Verify permanent deletion creates independent deletion records.

### Phase 11 — Super Admin and platform management

[Phase 11 tasks](tasks.md#phase-11--super-admin-and-platform-management)

**Depends on:** 09 and the identity controls in 04. **Outcome:** Operators can support customers and enforce restrictions without bypassing ownership or audit rules.
**Exit evidence**

- Prove read-only support through direct requests as well as UI controls. Verify fresh OTP, recorded reason, expiry, owner notice, secret exclusion and attribution to the actual administrator.
- Distinguish site and account restrictions, owner and administrator deletion, restricted exports and independent release of overlapping blocks.
- With phase 10 export controls, restrict one site in a ready two-site ZIP. Verify immediate denial, automatic removal of restricted files and metadata from the replacement, unchanged deadline and no additional request charge.
- Reject an invalid SMTP replacement without displacing working settings. Test retry limits, expired messages, audited resends and announcement targeting against current preferences.
- Verify maintenance responses, emergency actions, mandatory audit retention and the inability to disable the last active administrator.

### Phase 12 — Platform operations and infrastructure

[Phase 12 tasks](tasks.md#phase-12--platform-operations-and-infrastructure)

**Depends on:** Phase 03 for deployment and backup groundwork. Full recovery waits for Phase 09, the deployment and backup tasks, T10.03 and T11.02 (K20); scoped administrator recovery also requires T10.03 and the Phase 11 controls, as listed in the task register.

**Exit evidence**

- Rehearse deployment and rollback in isolation. Test an unhealthy release and an incompatible schema separately. A previous image is not a database rollback.
- Simulate an unavailable NFS mount. Confirm the operation fails with an alert rather than silently writing to local storage. Verify full and incremental chains, retention and checksum failures.
- Restore a point preceding permanent deletion, token and link revocation, suspension, password change and recovery-code use. Verify later safeguards survive and missing security records keep affected access closed. Never replay an uncertain external effect.
- Compare a verified empty installation, empty disaster recovery target, occupied target and unavailable data volume. Verify backup requirements, closed access on failure and the initial full backup gate.
- Verify fresh sessions, reconstructed safe work and no Redis restore or replay of old OTPs and mail. Exercise full CLI recovery and scoped administrator recovery with the phase 11 controls.
- Prepare the clean-VPS measurement procedure for the first production setup. Targets: at most 24 hours of lost data and 8 hours to recover service. Record actual results in phase 14.

### Phase 13 — Quality assurance and product acceptance

[Phase 13 tasks](tasks.md#phase-13--quality-assurance-and-product-acceptance)

**Depends on:** 10, 11 and 12. **Outcome:** A specific release candidate is supported by reproducible evidence.
**Exit evidence**

- Record the revision, image identities, environment, test inputs, expected and observed results, unresolved defects and links to evidence. Redact all secrets.
- With the issued connection details, connect a scripted MCP client to the release candidate. Complete discovery, editing, fixed preview, publication and rollback through MCP with a scripted client, and verify the result independently in a browser. On 2026-12-29 the owner limited these checks to MCP, without model-driven conversations.
- Repeat negative paths for isolation, stale writes, failed scans, interrupted publication, traffic exhaustion, revocation and restoration. Include Turkish and English, mobile and desktop, and keyboard navigation.
- Review the actual diff, migration compatibility, dependencies, coverage and all required checks. Resolve release blockers and repeat affected tests after changes.

### Phase 14 — Production release

[Phase 14 tasks](tasks.md#phase-14--production-release)

**Depends on:** 13 and explicit deployment authorization. **Outcome:** The owner and operator verify the first production deployment together before opening registration.

1. Identify the approved candidate and verify the empty target. If a release exists, require the upgrade backup and compatible rollback target. Check production secrets, independent recovery keys, NFS, DNS, SMTP, legal documents, alerts and support access.
2. Follow the controlled deployment procedure. Keep general registration closed during setup and verification. Complete bootstrap, verify administrator recovery and take a verified initial full backup.
3. Verify externally that customer HTTP addresses, panel HTTPS, REST, SSE, MCP, email, real publication and rollback work as intended.
4. Measure a clean-VPS recovery during initial setup using controlled data. Record the recovery point, lost-data interval, duration, restored content and absence of revoked or deleted access. Compare with both recovery targets.
5. Review the evidence and outstanding risks with the owner. Open registration only after release authorization. Monitor failures, queues, traffic, certificate status and backup success. Stop or roll back on a failed release gate.

## 5. Milestones

| Milestone               | Phases | Required demonstration                                                                    |
| ----------------------- | ------ | ----------------------------------------------------------------------------------------- |
| M1 — Product definition | 00–02  | Reviewed scope, design, engineering rules and test obligations                            |
| M2 — Foundation         | 03–04  | Clean startup, safe job dispatch and an approved identity reference flow                  |
| M3 — Connected platform | 05–06  | Atomic site creation and a real MCP connection                                            |
| M4 — Publishing engine  | 07–09  | A real assistant edits, shares, publishes and rolls back; metering and failure tests pass |
| M5 — Complete product   | 10–11  | Integrated customer and administrator journeys, including restrictions and audit          |
| M6 — Production ready   | 12–14  | Candidate evidence, demonstrated recovery and an explicitly authorized release            |

Phases 10 and 11 may proceed independently after the publishing contracts stabilize. Phase 12 starts its operational groundwork in parallel. The first scoped restore demonstration joins the phase 11 controls and phase 12 recovery path. Phase 13 requires all three outcomes.

## 6. Delivery and agent workflow

Use Engineering Skills Lab for generic workflow and role gates. Apply the [project rules](../AGENTS.md), [task register](tasks.md) and [quality profile](quality-profile.md) for Codomain-specific requirements, checks and evidence.

## 7. Decision register

These references retain the original D01–D25 numbering and include later decisions. They summarize the delivery baseline; detailed behavior remains in the product and architecture documents.

| ID                                                    | Area             | V1 decision                                                                                                                                                                                                                        |
| ----------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [D01](product.md#1-the-customer-journey)              | Focus            | AI-assisted static website creation, review, publication and recovery                                                                                                                                                              |
| [D02](product.md#2-v1-scope-and-addresses)            | Customers        | Individuals, freelancers and small businesses                                                                                                                                                                                      |
| [D03](product.md#11-customer-dashboard-and-mcp)       | AI clients       | One set of connection details for any assistant, no client-specific settings; see [MCP](product.md#11-customer-dashboard-and-mcp)                                                                                                  |
| [D04](architecture.md#1-runtime-topology)             | Backend          | NestJS and strict TypeScript; distinct API, MCP and Worker entry points                                                                                                                                                            |
| [D05](architecture.md#3-interfaces-and-identity)      | Frontend         | Next.js App Router; no duplicate backend or direct database access                                                                                                                                                                 |
| [D06](architecture.md#1-runtime-topology)             | Repository       | pnpm workspace, one lockfile, independent application builds                                                                                                                                                                       |
| [D07](architecture.md#4-data-ownership)               | Database         | PostgreSQL for authoritative records and critical job outcomes                                                                                                                                                                     |
| [D08](architecture.md#4-data-ownership)               | ORM              | TypeORM only, including migrations; no hand-written SQL or production schema synchronization                                                                                                                                       |
| [D09](architecture.md#2-code-boundaries)              | Architecture     | Modular monolith with pragmatic Clean Architecture and shared use cases                                                                                                                                                            |
| [D10](architecture.md#3-interfaces-and-identity)      | Dashboard API    | Versioned REST, OpenAPI-generated client and SSE                                                                                                                                                                                   |
| [D11](product.md#11-customer-dashboard-and-mcp)       | MCP transport    | Streamable HTTP with Bearer authentication at `/mcp` on the HTTPS panel origin                                                                                                                                                     |
| [D12](product.md#3-account-access-and-security)       | Authentication   | Redis-backed panel sessions; customer password or Google; separate local administrators with mandatory OTP                                                                                                                         |
| [D13](architecture.md#5-drafts-and-uploads)           | Storage          | Persistent local files, per-account SHA-256 deduplication, PostgreSQL metadata and ClamAV scanning                                                                                                                                 |
| [D14](architecture.md#8-background-work-and-events)   | Worker queue     | BullMQ with persistent Redis; critical intent in PostgreSQL; no Redis backup restore                                                                                                                                               |
| [D15](architecture.md#9-deployment-and-operations)    | Delivery         | Caddy, HTTPS management origin, HTTP customer live, draft and preview sites                                                                                                                                                        |
| [D16](product.md#2-v1-scope-and-addresses)            | Custom domains   | Outside V1, including verification, customer certificates and serving                                                                                                                                                              |
| [D17](product.md#2-v1-scope-and-addresses)            | Domain purchases | Outside V1                                                                                                                                                                                                                         |
| [D18](product.md#2-v1-scope-and-addresses)            | Commerce         | Open free registration; commercial plans and payments deferred                                                                                                                                                                     |
| [D19](product.md#4-sites-names-and-addresses)         | Site allowance   | Five sites by default, one platform address per site; configurable per account                                                                                                                                                     |
| [D20](product.md#6-version-history-and-retention)     | Versions         | Default 50, minimum two, live version protected within the limit                                                                                                                                                                   |
| [D21](product.md#9-storage-traffic-and-usage-limits)  | Quotas           | Shared 1 GB storage by default, optional site caps, 10 GB monthly traffic per site by default; [usage rules](product.md#9-storage-traffic-and-usage-limits)                                                                        |
| [D22](product.md#12-language-notifications-and-email) | Languages        | Turkish and English; English fallback. Repository-managed translations and mail templates                                                                                                                                          |
| [D23](architecture.md#9-deployment-and-operations)    | Environments     | Local laptop and single production VPS with Docker Compose; mounted NFS backups                                                                                                                                                    |
| [D24](quality-profile.md#changed-line-coverage)       | Coverage         | At least 80% of changed executable production lines plus direct critical-path tests                                                                                                                                                |
| [D25](../AGENTS.md)                                   | Delivery         | GitHub CLI issue → task branch or dedicated worktree → push → PR to `develop` → green build and required checks → squash and merge → verified cleanup → close issue. CI checks, server build; production requires manual approval. |
| [D26](architecture/adr/0005-domain-first-modules.md)  | Code ownership   | Capability-first server modules with internal Clean Architecture, separate application entry points and public contracts; explicit interfaces and acyclic dependencies                                                             |

## 8. Review checkpoints and next steps

| Checkpoint | Evidence to review before continuing                                                   |
| ---------- | -------------------------------------------------------------------------------------- |
| End of 02  | Product scope, architecture, repository instructions and quality criteria              |
| During 04  | The first complete identity flow across browser, API, persistence, Worker and tests    |
| End of 09  | Real publication, failure preservation, rollback and measured traffic enforcement      |
| End of 13  | Candidate revision, MCP qualification results, recovery rehearsal and release blockers |
| During 14  | Actual production checks, measured clean-VPS recovery and release authorization        |

**Next:** review the baseline with the owner, then translate phases and acceptance dependencies into Beads. Coordinate CI/CD setup and the first production deployment with the owner.
