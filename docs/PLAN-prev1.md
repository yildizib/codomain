# Codomain MVP delivery plan

> **Previous plan.** Archived from develop at `1d092a78ec08da322edaaf731199b3d65bd523cf`. The revision baseline recorded 226/263 leaf tasks and 17/22 main items as complete. Closure status below includes subsequently reconciled evidence.

Codomain lets a customer publish static files prepared by their own AI assistant. The customer reviews the exact scanned content, approves it and serves it over HTTPS. The MVP includes the full [product brief](product-prev1.md), including paid custom domains and certificates. The [task register](TASKS-prev1.md) tracks delivery.

## Roadmap

| Phase | Outcome | Exit evidence |
| --- | --- | --- |
| [1. First HTTPS publication](TASKS-prev1.md#phase-1) | A verified customer connects their assistant and publishes reviewed content on a Codomain subdomain. | Complete the journey with a real account. Recreate containers and reopen the same content. Verify Caddy-only ingress and restore the first site and database from an off-VPS backup. |
| [2. Updates and recovery](TASKS-prev1.md#phase-2) | Customers manage versions and control which addresses are online. | Publish two versions, restore the first, exercise retention and take one address offline. A failed change preserves the previous live content. |
| [3. Accounts and operations](TASKS-prev1.md#phase-3) | Customers manage access and view activity. Administrators manage accounts, domains, usage and quota. | Verify both account states, private histories, concurrent allocations and settings refresh after reconnect. |
| [4. Custom domains and SSL](TASKS-prev1.md#phase-4) | Customers connect or buy a domain and supply or buy a certificate. | Verify HTTPS for both domain sources and certificate options. Publish and roll back across linked addresses while preserving individual offline status. |
| [5. Release acceptance](TASKS-prev1.md#phase-5) | Operate and recover the complete MVP on one VPS under Docker Compose. | Pass K1–K15 on the release candidate, including independent recovery on a clean VPS. |

On 2026-12-04 the Product Owner confirmed that a public test domain and VPS are not yet available. Phase 1 public DNS, public ACME issuance, separate-host ingress and VPS evidence remain open until an authorized target is provided. Local TLS and isolated deployment reports retain their documented scope.

On 2026-12-10 the Product Owner deferred real external VPS, public DNS, public SSL and provider operations/evidence to Phase 5 final acceptance. Locally integrated prerequisites with independently verified deterministic contracts may unblock subsequent local implementation and recovery verification. Existing outstanding external requirements remain open; no local fixture is public/provider acceptance and no release approval is granted until all K1–K15 evidence is complete. Track [F-006/T10](features/F-006-approved-publication/tasks-prev1.md), [T-005](features/T-005-offsite-backup-and-restore/tasks-prev1.md), [F-015/T10](features/F-015-domain-purchase/tasks-prev1.md) and F-016 external evidence in final acceptance; real expenditures require separate authorization.

## Deployment and data ownership

- Build one versioned application image. Run Web, MCP and Worker as separate NestJS processes using TypeORM and PostgreSQL. Run Caddy, PostgreSQL and ClamAV as supporting services. PostgreSQL owns upload state, job leases, site metadata, version references and transition histories. Use positive BIGINT identifiers internally and decimal strings in JSON.
- Publish only Caddy's TCP ports 80 and 443. Route dashboard, MCP, authorized previews and live sites through Caddy. Limit private network membership to service dependencies. Keep Caddy administration private. Host SSH is a separate operations channel.
- Provision fixed-name external volumes for PostgreSQL, private quarantine, sealed site content and Caddy data. MCP persists files before acknowledging acceptance. The Worker persists sealed bytes before committing their version reference. Serve content through read-only access. Keep quarantine inaccessible to Caddy and enforce preview expiry and revocation on the serving path.
- On update, check that the expected production volumes exist, pull the pinned image, wait for PostgreSQL readiness, run one migration job and start the new application services only after success. Stop on missing storage or migration failure. Verify Web, MCP, Worker and an existing site's HTTPS response after deployment.
- For an off-VPS recovery point, pause new writes and cleanup, drain in-flight writes, and capture PostgreSQL, accepted uploads, sealed content and HTTPS data together with a checksum manifest. Encrypt the backup. Keep backup access and decryption credentials recoverable independently of the VPS. Validate references and hashes before opening restored traffic.

## Acceptance criteria

| ID | Required behavior and evidence |
| --- | --- |
| K1 | A verified customer issues a token, uploads to their subdomain, reviews and approves a version and opens that exact content over public HTTPS. |
| K2 | Path or content validation failure and incomplete or failed scans block preview. A clean scan yields a sealed, time-limited, revocable preview isolated from dashboard credentials. Approval for content A cannot publish B. |
| K3 | File acceptance and queue insertion commit together after durable storage. An identical retry returns the original operation. Reusing its key with different input returns a conflict. |
| K4 | An approved update or rollback selects the intended immutable version. Failed publication or rollback preserves the previous live site. |
| K5 | A site has a shared version history across hostnames and a retention target of the latest 50 versions. Listing, deletion and pruning preserve live content under the agreed retention rule. |
| K6 | Inactive accounts can sign in, read their records and take one publication offline. MCP access, token and domain management, publication and restoration are blocked. Other live sites, domain records and versions survive. |
| K7 | Dashboard and MCP enforce hostname uniqueness and the same transactional quota under concurrency (initially five). Instances refresh settings after save and reload after reconnect. |
| K8 | Entity changes and history entries commit together with actor, source, time and transition. Activity shows outcome and resource, preserves deletion history, isolates accounts and excludes secrets. Administrative changes identify the administrator. |
| K9 | Existing custom hostnames work after customer DNS configuration. Purchased domains are routed automatically. Customers can supply their certificate without an extra SSL fee or buy SSL. |
| K10 | Linked online hostnames publish and roll back together. Taking one offline preserves the others. Later site updates keep the offline address closed. |
| K11 | Another MCP instance can continue an accepted operation. Workers claim jobs with FOR UPDATE SKIP LOCKED and commit a time-limited lease before processing. Expired leases can be reclaimed. Stale completion and retries cannot duplicate versions or publication effects. |
| K12 | The integrated commit has a full build, applicable checks, independent Tester results for the criteria and a Reviewer report containing the Architect's assessment of that commit. The Product Owner records final acceptance. |
| K13 | After an image update, container recreation and same-disk VPS restart, verify database records and file hashes for a live site, an older version and a pending accepted upload. The site remains reachable, rollback succeeds, the upload completes and TLS data persists. |
| K14 | Inspect effective production port bindings and verify access from a separate machine. Intended HTTPS routes work through Caddy. Web, MCP, Worker, PostgreSQL, ClamAV and Caddy administration cannot be reached directly. |
| K15 | Restore the last successful encrypted off-VPS backup on a clean VPS without the old disks. Verify hostname mapping, live hashes, history, rollback, HTTPS and pending work. A missing or mismatched referenced file prevents traffic from opening. |

## Decisions before implementation

| Before | Decision |
| --- | --- |
| T-002 | Verify the T-001 contracts for MCP-initiated HTTPS uploads, owner approval in the dashboard opened from Codex, and Caddy-managed per-host certificates. |
| T-005 | The Product Owner sets maximum acceptable data loss, recovery time, retention and off-VPS backup destination. Derive the schedule from those decisions. Complete VPS loss recovers to the last successful backup. |
| F-009 | Keep the newest 50 retained versions per site plus older selected versions and valid unresolved rollback targets. [ADR-0010](architecture/adr/0010-site-version-retention.md). |
| F-011 | Preserve activity and state history without automatic expiry in this delivery. Explicitly approve storage retention periods before enabling automated deletion. [ADR-0012](architecture/adr/0012-account-private-activity-history.md). |
| F-012 | Record per-account ready upload and sealed manifest bytes; retain removed hostnames as reserved tombstones in the MVP. [ADR-0013](architecture/adr/0013-account-domain-administration.md). |
| F-013 | Reduced allowance applies to future allocations only; existing allocations and publications are retained. [ADR-0014](architecture/adr/0014-live-quota-configuration.md). |
| F-014 through F-016 | Select domain and SSL providers and wildcard support. Decide whether a change in the set of affected hostnames requires renewed customer approval. |
