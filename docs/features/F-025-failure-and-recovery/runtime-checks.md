# F-025 · T01.02b — Runtime checks and owning tasks

[Architecture §11](../../architecture.md#11-verification-and-release-gates) · [Plan §4](../../plan.md#4-delivery-phases) · [Task register](../../tasks.md)

These checks can only be proven by running software. A check is complete only with evidence recorded in its owning task.

## Phase 03 — Project foundation

| # | Check | Source | Owning task |
|---:|---|---|---|
| 5 | Duplicate delivery interruptions after database commit, enqueue, side effects; safe recovery/no duplicate mutation/no blind uncertain replay | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T03.03 T03.03b |
| 6 | Real delivery: Caddy compression | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T03.05 T03.05a |
| 19 | Access separation: SSE revocation | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T03.06 T03.06b |
| 23 | Phase 03: establish applications and environment build/run checks | [plan §4, Phase 03](../../plan.md#phase-03--project-foundation) | T03.01 T03.01a-b |
| 24 | Phase 03: isolated infrastructure starts, persists across restart, readiness/shutdown and validated settings | [register](../../tasks.md) | T03.02 T03.02b |
| 25 | Phase 03: transactional critical intent; interrupt before/after enqueue and after side effect, safe recovery | [register](../../tasks.md) | T03.03 T03.03a-b |
| 26 | Phase 03: test cleanup on success/failure/cancellation and interrupted-run recovery preserving unrelated resources | [register](../../tasks.md) | T03.04 T03.04b |
| 27 | Phase 03: real Caddy compression, range responses, concurrent transfers, disconnects and restarts | [register](../../tasks.md) | T03.05 T03.05a |
| 29 | Phase 03: request correlation, localized errors and authenticated SSE reconnection without secret leakage | [register](../../tasks.md) | T03.06 T03.06b |
| 83 | Demonstrate development mail cannot reach customers | [plan §4, Phase 03](../../plan.md#phase-03--project-foundation) | T03.02 T03.02a-b |
| 84 | Verify legitimate TypeORM transaction passes the prohibited-dependency/raw-SQL checks | [plan §4, Phase 03](../../plan.md#phase-03--project-foundation) | T03.01 T03.01b |
| 85 | Distinguish ordinary Redis restart from backup restoration | [plan §4, Phase 03](../../plan.md#phase-03--project-foundation) | T03.03 T03.03b |

## Phase 04 — Identity and authentication

| # | Check | Source | Owning task |
|---:|---|---|---|
| 13 | Access separation: customer isolation | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T04.01 T04.01a |
| 15 | Access separation: bootstrap expiry | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T04.03 T04.03b |
| 18 | Access separation: session termination | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T04.01 T04.01b; T04.02 T04.02b |
| 75 | Demonstrate expired link and resend through browser reference flow | [plan §4, Phase 04](../../plan.md#phase-04--identity-and-authentication) | T04.01 T04.01b |
| 76 | Demonstrate password reset and immediate session invalidation | [plan §4, Phase 04](../../plan.md#phase-04--identity-and-authentication) | T04.01 T04.01b |
| 77 | Verify password change does not revoke independent MCP credentials | [plan §4, Phase 04](../../plan.md#phase-04--identity-and-authentication) | T04.02 T04.02a; T06.01 T06.01b |
| 78 | Verify unverified customer cannot enter Dashboard or MCP | [plan §4, Phase 04](../../plan.md#phase-04--identity-and-authentication) | T04.01 T04.01b |
| 79 | Verify Google linking cannot bypass ownership checks | [plan §4, Phase 04](../../plan.md#phase-04--identity-and-authentication) | T04.02 T04.02a |
| 80 | Verify account data isolation | [plan §4, Phase 04](../../plan.md#phase-04--identity-and-authentication) | T04.01 T04.01a |
| 81 | Complete setup with one-time bootstrap token; verify wizard cannot grant general admin access and bootstrap stops after setup | [plan §4, Phase 04](../../plan.md#phase-04--identity-and-authentication) | T04.03 T04.03a-b |
| 82 | Verify recovery works during SMTP failure | [plan §4, Phase 04](../../plan.md#phase-04--identity-and-authentication) | T04.03 T04.03b |

## Phase 05 — Sites and platform domains

| # | Check | Source | Owning task |
|---:|---|---|---|
| 1 | Concurrent ownership: real PostgreSQL independent-connection races for same address or last site slot; only valid capacity commits | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T05.01 T05.01b |
| 30 | Race two owners for same address and last account slot; no orphaned records | [plan §4, Phase 05](../../plan.md#phase-05--sites-and-platform-domains) | T05.01 T05.01b |
| 31 | Exercise rename/reversion, trash, restore at capacity, early permanent deletion; restoration does not republish or revive old links | [plan §4, Phase 05](../../plan.md#phase-05--sites-and-platform-domains) | T05.02 T05.02a-b |

## Phase 06 — AI integration and MCP

| # | Check | Source | Owning task |
|---:|---|---|---|
| 16 | Access separation: token replay | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T06.01 T06.01b |
| 17 | Access separation: panel-only actions | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T06.02 T06.02a |
| 32 | Each supported client: prompt rendering, connection/authentication/tool discovery; real assistant finds owned site and creates site | [plan §4, Phase 06](../../plan.md#phase-06--ai-integration-and-mcp) | T06.03 T06.03a-b |
| 33 | Per-account, per-token and operation limits, 429, Retry-After, identical/conflicting replay | [plan §4, Phase 06](../../plan.md#phase-06--ai-integration-and-mcp) | T06.01 T06.01a; T06.02 T06.02a-b |
| 86 | Confirm plaintext MCP requests, expired/revoked tokens, other owners' site IDs and panel-only actions are rejected; issuance replay does not return secret | [plan §4, Phase 06](../../plan.md#phase-06--ai-integration-and-mcp) | T06.01 T06.01b; T06.02 T06.02a |

## Phase 07 — Content and drafts

| # | Check | Source | Owning task |
|---:|---|---|---|
| 2 | Concurrent upload reservations for last free bytes | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T07.02 T07.02b |
| 3 | Stale edit: revoke/rotate lease during processing; old worker write fails and clean draft/accounting remain correct | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T07.01 T07.01b; T07.03 T07.03b |
| 34 | Upload batch separate invalid paths/hash mismatch/rejected scan; no partial publication, unintended charge or leaked staging file | [plan §4, Phase 07](../../plan.md#phase-07--content-and-drafts) | T07.02 T07.02a; T07.03 T07.03a-b |
| 35 | Race last-free-byte reservations; account/site caps; cross-account deduplication undiscoverable | [plan §4, Phase 07](../../plan.md#phase-07--content-and-drafts) | T07.02 T07.02a-b |
| 36 | At full quota replace equal-sized file with/without trash reference; race reference change against commit; account/site totals independently | [plan §4, Phase 07](../../plan.md#phase-07--content-and-drafts) | T07.02 T07.02b; T07.03 T07.03b |
| 37 | Fully deduplicated batches commit/expire at five-minute boundary; processing clock starts at commit and retries do not reset it | [plan §4, Phase 07](../../plan.md#phase-07--content-and-drafts) | T07.02 T07.02b |
| 38 | Disconnect/resume correct token, stale lease, release during processing, revoke during scan; deadlines/references/reservations | [plan §4, Phase 07](../../plan.md#phase-07--content-and-drafts) | T07.01 T07.01b; T07.03 T07.03a-b |
| 39 | Interrupt Worker after verified-byte write before draft update; last clean draft survives and cleanup preserves referenced content | [plan §4, Phase 07](../../plan.md#phase-07--content-and-drafts) | T07.03 T07.03b |

## Phase 08 — Versions and previews

| # | Check | Source | Owning task |
|---:|---|---|---|
| 40 | Preview link stability under editing; distinct content and permanent revocation of old draft links | [plan §4, Phase 08](../../plan.md#phase-08--versions-and-previews) | T08.01 T08.01b |
| 41 | Retry reuses unchanged retained version; settings-only change makes distinct version without duplicate file bytes | [plan §4, Phase 08](../../plan.md#phase-08--versions-and-previews) | T08.01 T08.01b |
| 42 | Version limits two/default 50/reduction, live protection, eligible eviction on successful capture, reject restore at capacity | [plan §4, Phase 08](../../plan.md#phase-08--versions-and-previews) | T08.02 T08.02a-b |
| 44 | Panel-only deletion/purge, reference cleanup and confirmation before discarding unversioned edits | [plan §4, Phase 08](../../plan.md#phase-08--versions-and-previews) | T08.02 T08.02a |

## Phase 09 — Publication and hosting

| # | Check | Source | Owning task |
|---:|---|---|---|
| 4 | Publication interruptions before capture, after capture, at live switch; verify draft, retained versions, preview validity and prior publication | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T09.01 T09.01b |
| 7 | Real delivery: Range | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T03.05 T03.05a; T09.02 T09.02b |
| 8 | Real delivery: conditional requests | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T09.02 T09.02b |
| 9 | Real delivery: SPA routing | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T09.02 T09.02a |
| 10 | Real delivery: revoked links | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T09.02 T09.02b |
| 11 | Real delivery: cache policies | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T09.02 T09.02b |
| 12 | Real delivery: quota crossing with concurrent transfers | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T03.05 T03.05a-b; T09.03 T09.03a-b |
| 28 | Phase 03: actual outgoing bytes govern next request immediately; carry measurement gaps | [register](../../tasks.md) | T03.05 T03.05b; T09.03 T09.03a-b |
| 43 | At version limit, save-before-reset and rollback preserve state/link without eviction or rotation | [plan §4, Phase 09](../../plan.md#phase-09--publication-and-hosting) | T08.02 T08.02b; T09.01 T09.01b |
| 45 | Real assistant/browser draft → preview → continued editing → approved publication → rollback; public HTTP, management/MCP HTTPS | [plan §4, Phase 09](../../plan.md#phase-09--publication-and-hosting) | T09.04 T09.04b |
| 46 | Interrupt before capture/after capture/live switch; verify state surviving each failure boundary | [plan §4, Phase 09](../../plan.md#phase-09--publication-and-hosting) | T09.01 T09.01b |
| 47 | Wrong-case paths, missing assets, range, conditional requests, compression, cache, rename, stale links, offline status, independent restrictions | [plan §4, Phase 09](../../plan.md#phase-09--publication-and-hosting) | T09.02 T09.02a-b |
| 48 | SPA case-only mismatch 404 vs unknown navigation; warm-cache same-URL byte changes across publish/rollback; valid unchanged 304; immutable cache only verified hash URLs | [plan §4, Phase 09](../../plan.md#phase-09--publication-and-hosting) | T09.02 T09.02b |
| 49 | Actual outgoing bytes under concurrency, partial transfers, disconnects and restarts; admitted transfer finishes across cap, new requests immediately denied | [plan §4, Phase 09](../../plan.md#phase-09--publication-and-hosting) | T03.05 T03.05a-b; T09.03 T09.03a-b |
| 50 | Independent/pooled/hybrid traffic policies, next-month changes, top-ups, UTC rollover, restoration only when all blocks clear | [plan §4, Phase 09](../../plan.md#phase-09--publication-and-hosting) | T09.03 T09.03b |

## Phase 10 — Customer Dashboard

| # | Check | Source | Owning task |
|---:|---|---|---|
| 51 | Notification quota warnings/alerts and mandatory MCP notices at every threshold | [plan §4, Phase 10](../../plan.md#phase-10--customer-dashboard) | T10.02 T10.02b |
| 52 | OTP-protected export during pending deletion; owner-only download, scope, expiry, removal and permanent-deletion deadline | [plan §4, Phase 10](../../plan.md#phase-10--customer-dashboard) | T10.03 T10.03b |
| 53 | Cancel owner deletion: sites offline, tokens inactive, old links invalid; permanent deletion independently recorded | [plan §4, Phase 10](../../plan.md#phase-10--customer-dashboard) | T10.03 T10.03a |
| 72 | Enforced limits: concurrent uploads do not spend same free bytes; exhausting one site quota does not interrupt another; explain stop/resumption | [product §17](../../product.md#17-v1-acceptance-scenarios) | T07.02 T07.02b; T09.03 T09.03a-b; T10.02 T10.02b |
| 87 | Verify Dashboard and MCP agree on site status, version selection, traffic, storage, job outcomes and corrective actions | [plan §4, Phase 10](../../plan.md#phase-10--customer-dashboard) | T10.01 T10.01a-b |
| 88 | Check language selection, English fallback and notification preferences | [plan §4, Phase 10](../../plan.md#phase-10--customer-dashboard) | T10.01 T10.01b; T10.02 T10.02a-b |

## Phase 11 — Super Admin and platform management

| # | Check | Source | Owning task |
|---:|---|---|---|
| 14 | Access separation: support read-only mode | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T11.01 T11.01a-b |
| 54 | Read-only support via direct requests and UI; fresh OTP, reason, expiry, owner notice, secret exclusion, actual admin attribution | [plan §4, Phase 11](../../plan.md#phase-11--super-admin-and-platform-management) | T11.01 T11.01a-b |
| 55 | Distinguish site/account restrictions, owner/admin deletion, restricted exports and independent release of overlapping blocks | [plan §4, Phase 11](../../plan.md#phase-11--super-admin-and-platform-management) | T11.02 T11.02a-b |
| 56 | Restrict site in ready two-site ZIP: immediate denial, filtered files/metadata, unchanged deadline, no extra charge | [plan §4, Phase 11](../../plan.md#phase-11--super-admin-and-platform-management) | T11.04 T11.04a |
| 57 | SMTP invalid replacement preserves current settings; retry limits, expired messages, audited resend and announcement targeting/preferences | [plan §4, Phase 11](../../plan.md#phase-11--super-admin-and-platform-management) | T11.03 T11.03a-b |
| 58 | Maintenance responses, emergency actions, audit retention, last active administrator cannot be disabled | [plan §4, Phase 11](../../plan.md#phase-11--super-admin-and-platform-management) | T11.02 T11.02b; T11.01 T11.01b |
| 73 | Account control: end sessions, revoke assistant, export, cancel pending owner deletion; support remains read-only and attributable | [product §17](../../product.md#17-v1-acceptance-scenarios) | T04.01 T04.01b; T06.01 T06.01a; T10.03 T10.03a-b; T11.01 T11.01b |

## Phase 12 — Platform operations and infrastructure

| # | Check | Source | Owning task |
|---:|---|---|---|
| 20 | Data recovery: restore chain containing subsequently deleted account and completed external operation; verify neither returns | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T12.03 T12.03a-b |
| 59 | Deployment/rollback rehearsal: unhealthy release and incompatible schema separately | [plan §4, Phase 12](../../plan.md#phase-12--platform-operations-and-infrastructure) | T12.01 T12.01b |
| 60 | Simulate unavailable NFS; fail with alert rather than write locally; verify full/incremental chains, retention, checksum failures | [plan §4, Phase 12](../../plan.md#phase-12--platform-operations-and-infrastructure) | T12.02 T12.02a |
| 61 | Restore point before deletion/revocation/suspension/password/recovery-code change; later safeguards survive, missing records keep access closed, no uncertain external replay | [plan §4, Phase 12](../../plan.md#phase-12--platform-operations-and-infrastructure) | T12.02 T12.02b; T12.03 T12.03b |
| 62 | Compare verified empty installation, empty recovery target, occupied target and unavailable volume; backup requirements and access closure on failure | [plan §4, Phase 12](../../plan.md#phase-12--platform-operations-and-infrastructure) | T12.01 T12.01b |
| 63 | Fresh sessions, reconstructed safe work, no Redis restore/old OTP or mail replay; full CLI and scoped admin recovery | [plan §4, Phase 12](../../plan.md#phase-12--platform-operations-and-infrastructure) | T12.03 T12.03a-b; T12.04 T12.04a-b |
| 89 | Verify no Redis restore or replay of old OTPs and mail during recovery | [plan §4, Phase 12](../../plan.md#phase-12--platform-operations-and-infrastructure) | T12.03 T12.03a-b |

## Phase 13 — Quality assurance and product acceptance

| # | Check | Source | Owning task |
|---:|---|---|---|
| 22 | User journey / V1 acceptance scenarios, including real connections from every supported AI client | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T13.01 T13.01a-b |
| 65 | Each of seven clients: version, prompt connection, discovery, editing, fixed preview, publication and rollback; independently browser-verify | [plan §4, Phase 13](../../plan.md#phase-13--quality-assurance-and-product-acceptance) | T13.01 T13.01a-b |
| 66 | Repeat negative isolation, stale writes, failed scans, interrupted publication, traffic exhaustion, revocation and restoration; Turkish/English, mobile/desktop, keyboard | [plan §4, Phase 13](../../plan.md#phase-13--quality-assurance-and-product-acceptance) | T13.02 T13.02a |
| 69 | First publication: connect each supported client using its generated prompt, find a site by name and publish static content | [product §17](../../product.md#17-v1-acceptance-scenarios) | T13.01 T13.01a-b |
| 70 | Review without surprises: edits do not change reviewed V5; publishing V5 shows reviewed snapshot and preserves newer work | [product §17](../../product.md#17-v1-acceptance-scenarios) | T13.01 T13.01b |
| 71 | Safe failure: rejected batch, stale editor, interrupted scan or failed publication preserves clean draft/prior publication; retries do not duplicate effects | [product §17](../../product.md#17-v1-acceptance-scenarios) | T07.03 T07.03b; T09.01 T09.01b; T13.02 T13.02a |
| 90 | Record revision, image identities, environment, inputs, expected/observed results, unresolved defects and evidence links, with secrets redacted | [plan §4, Phase 13](../../plan.md#phase-13--quality-assurance-and-product-acceptance) | T13.01 T13.01a |

## Phase 14 — Production release

| # | Check | Source | Owning task |
|---:|---|---|---|
| 21 | Measure initial clean-VPS recovery against both targets | [architecture §11](../../architecture.md#11-verification-and-release-gates) | T14.02 T14.02a |
| 64 | Prepare clean-VPS recovery measurement; 24h RPO and 8h RTO; record actual results in phase 14 | [plan §4, Phase 14](../../plan.md#phase-14--production-release) | T12.03 T12.03b; T14.02 T14.02a |
| 67 | External production verification: HTTP customer addresses, HTTPS panel/REST/SSE/MCP, email, real publication and rollback | [plan §4, Phase 14](../../plan.md#phase-14--production-release) | T14.02 T14.02a |
| 68 | Measure clean-VPS recovery with controlled data; record recovery point, loss interval, duration, restored content, absence of revoked/deleted access against targets | [plan §4, Phase 14](../../plan.md#phase-14--production-release) | T14.02 T14.02a |
| 74 | Recovery: clean VPS serves selected recovery point without deleted content, old sessions or uncertain jobs; measure recovery time/data loss against objectives | [product §17](../../product.md#17-v1-acceptance-scenarios) | T12.03 T12.03a-b; T14.02 T14.02a |
| 91 | Verify clean/occupied target and upgrade backup/compatible rollback requirements before release | [plan §4, Phase 14](../../plan.md#phase-14--production-release) | T14.01 T14.01a-b |
| 92 | Complete bootstrap, verify administrator recovery and take verified initial full backup before opening registration | [plan §4, Phase 14](../../plan.md#phase-14--production-release) | T14.01 T14.01b |
