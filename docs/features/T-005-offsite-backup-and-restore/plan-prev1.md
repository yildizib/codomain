# T-005 · Offsite backup and restore

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 1 register](../../TASKS-prev1.md#phase-1) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Recovery operator. **Delivery owner:** Developer. **Prerequisites:** T-002, F-004, F-006.

## Outcome

Implement consistent encrypted off-VPS backup and restore. Exercise the first site and database on a clean host, including quarantine, sealed content, HTTPS data and manifest validation.

## Acceptance

These local criteria contribute to K15 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Agree the backup destination, retention, data-loss window and recovery time with the PO. |
| K2 | Quiesce writes and cleanup, drain active writers and encrypt a common database, files and TLS snapshot with a manifest. |
| K3 | Restore on a clean host using independently recoverable credentials and validate references before opening traffic. |
| K4 | Recover live content and pending work from offsite storage and reject a restore with a mismatched file. |

## Acceptance scenario

A clean VPS can restore the live site and resume a pending upload. A missing referenced artifact keeps traffic closed. Verify existing writes resume after the backup attempt.

## Architecture and sequencing

### Dashboard request drain ([#70](https://github.com/yildizib/codomain/issues/70))

T46 and the PO selected an admission and settlement boundary for the Nest dashboard under [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md). Await actual handler work independently of the HTTP response or subscription lifetime. Close admission when shutdown is observed, including routes that write on GET, and keep the accepted [periodic HTTPS drain](#web-https-reconciliation-drain-66) and its dependencies intact.

| Local acceptance | Expected result | Independent proof |
|---|---|---|
| K2j | Once shutdown is observed, admit no new dashboard handler. Admitted work settles before settings and PostgreSQL teardown even after an ordinary client disconnect. Connected responses retain existing behavior. | Tester runs the compiled Web entry point on loopback with disposable migrated PostgreSQL and synthetic accounts. Hold a normal admitted dashboard mutation before checkout of its transaction, then verify the durable row and associated history separately, admission closure, dependency ordering and connected response behavior. |

The separate serving listeners, ingress fencing and Caddy TLS storage stability remain outside this local dashboard lifecycle issue. Regression-check the accepted HTTPS reconciliation drain. Test fixture timing does not set a production stop budget.

### MCP request drain ([#68](https://github.com/yildizib/codomain/issues/68))

T40 and the PO selected a local MCP process boundary under [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md). HTTP response closure does not by itself establish that an admitted asynchronous operation has settled. Close admission on observed shutdown and keep settings and database available while admitted tool, authentication/activity and upload work settle. Preserve the established protocol, authorization and storage contracts.

| Local acceptance | Expected result | Independent proof |
|---|---|---|
| K2h | Admit no new MCP work after shutdown is observed. Wait for admitted tool work through callback settlement even if the client disconnects; preserve ordinary connected responses. | Tester uses the compiled MCP entry point, a deterministic gate, disposable migrated PostgreSQL and separate durable readback. |
| K2i | Admitted upload PUTs settle through file, slot and audit handling before shutdown completes. An interrupted upload follows its established failure path; a failed or unobserved drain is not clean completion. | Tester uses synthetic upload files and independent DB and disk readback before and after controlled completion or interruption. |

This is a local MCP drain; dashboard writers, a separate purchase worker where deployed, ingress, Caddy TLS storage and cross-service capture remain separate.

### Web HTTPS reconciliation drain ([#66](https://github.com/yildizib/codomain/issues/66))

T34 and the PO selected the Web process's periodic HTTPS reconciliation as the next local K2 prerequisite under [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md) and [ADR-0017](../../architecture/adr/0017-custom-certificates-and-linked-publication.md). The timer currently stops without awaiting the admitted pass. Preserve existing locks, storage and durable retry rules.

| Local acceptance | Expected result | Independent proof |
|---|---|---|
| K2f | Once SIGTERM is observed, admit no new tick. An admitted pass can finish its HTTPS file selection, local reload, verification and durable DB transition before Web exits and closes its DB and required local dependencies. Idle or HTTPS-disabled shutdown starts no final pass. | Tester runs the compiled Web entry point with disposable migrated PostgreSQL, synthetic HTTPS files and a deterministic local Caddy fixture. Hold a pass at reload and read DB and disk separately. |
| K2g | A failed admitted reconciliation is visible as an unsuccessful shutdown, remains durably retryable, and is reconciled on restart after the dependency recovers. Ordinary retries while running keep their existing behavior. | Tester observes the failed reload, exit status and retained retry state, then verifies restart and disk/DB agreement. |

Dashboard and MCP request-driven writers, any separate purchase worker, ingress fencing and stable Caddy TLS storage remain separate from this process boundary. A successful Web drain does not authorize capture.

### Scan Worker drain ([#63](https://github.com/yildizib/codomain/issues/63))

The Mimar and PO selected one partial K2 boundary under ADR-0005: the normal scan Worker settles its writes before closing the database. This slice is independent of staged manifest and restored-reference verification.

| Local acceptance | Expected result | Independent proof |
|---|---|---|
| K2c | Once shutdown is observed, start no new reconciliation or claim. Let admitted cleanup finish and leave the queued upload recoverable. | Tester, normal Worker process, isolated migrated PostgreSQL and synthetic files with deterministic synchronization. |
| K2d | Account for a claim already in progress when shutdown arrives. Wait for the active scan's durable transition and any in-flight lease renewal before closing the database. Restart the same entry point and complete the queued upload once. | Tester, separate DB and file readback for the job, committed artifact, hashes and completion count. |
| K2e | A failed, interrupted or unobserved drain does not authorize a checkpoint. Existing lease expiry and stale-owner rules still apply. | Tester, bounded fixture and recovery readback. The fixture deadline does not establish a production timeout. |

Full capture still requires maintenance ownership, an ingress and writer fence, and stable Caddy TLS data. This issue covers only the Worker lifecycle.

Capture one recovery point across the database, accepted content and TLS data. [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md)

Full backup and restore implementation requires an accepted first-publication candidate and an agreed backup destination, retention, acceptable data loss and recovery time before configuring a schedule. F-006 scoped implementation was merged in [PR #29](https://github.com/yildizib/codomain/pull/29); external K4 acceptance remains open. The production backup destination and operating policy await a decision.

The Architect recommended implementing the staged integrity check independently because it reads a private staging directory and has no dependency on publication schema, storage provider, backup schedule or archive format. The Product Owner approved this limited K3/K4 implementation. Existing ADRs cover the boundary. Full K3 and K4 still require decryption using independently recoverable credentials, database-reference validation, a clean-host restore from offsite storage, and validation before opening traffic.

The verifier reads a versioned manifest and four role directories for the PostgreSQL dump, quarantine, sealed content and HTTPS state. It requires exactly one nonempty database dump and accounts for each regular payload file by role, relative path, byte count and SHA-256. A complete staged set with all advertised bytes succeeds. Malformed manifests, unsupported versions, incomplete inventory, a missing or extra file, an unsafe path or filesystem entry, or a different digest fail. Run the read-only command against a private, static staging directory. See the [CLI contract](staged-verifier.md).

### Local manifest producer ([#58](https://github.com/yildizib/codomain/issues/58))

PO accepts the Mimar's recommendation to deliver the producer under K2 independently, using ADR-0005 and the existing v1 staging contract. The affected user is a recovery operator with an already assembled, private static stage. F-006 public first-publication evidence, backup policy, remote storage and VPS are gates for full T-005 acceptance; they are not needed for this slice. No live capture, encryption, upload, schedule, restore or ingress control is included.

| Local acceptance | Expected result | Independent proof |
|---|---|---|
| K2a | Produce a deterministic v1 inventory with role, relative path, SHA-256 and byte count across the four role directories, including one nonempty dump. Leave payloads unchanged; the existing verifier accepts it and rejects a later byte change. | Tester, static synthetic stages and existing verifier, after Reviewer and before applicable CI. |
| K2b | Fail for a missing role, bad dump count/size, unsafe paths or unsafe entries. Do not publish a partial manifest, overwrite an existing manifest or allow a second concurrent publisher to replace it. | Tester, isolated local fixtures after Reviewer and before applicable CI. |

The full recovery set contains the PostgreSQL logical dump, accepted quarantined uploads, all committed sealed artifacts and manifests, and persistent Caddy HTTPS data. Fence ingress and coordinate backup, deploy and restore before pausing writers, cleanup and Caddy TLS writes. Capture only after a successful drain. Resume source writes after the capture attempt. Publish a recovery point only after encryption, upload and remote verification succeed.

Restore into fresh private storage with the matching deployment and database schema. Authenticate the archive, validate the staged inventory, restore PostgreSQL privately, then check database references and smoke-test before enabling ingress. A staged tree can match its manifest while omitting a file referenced by PostgreSQL. The full restore must keep traffic closed in that case. Keep deployment configuration, backup access and decryption material independently recoverable. [GitHub issue #30](https://github.com/yildizib/codomain/issues/30)

### Private restored upload and sealed reference gate ([#59](https://github.com/yildizib/codomain/issues/59))

PO accepts T20's separate read-only ADR-0005 verifier for a recovery operator with restored private PostgreSQL and explicit static quarantine/content roots, after staged inventory and before writers, cleanup and ingress. Use existing durable layouts and keep the staged manifest and private certificate verifiers unchanged. This slice is not a restore orchestrator or production recovery claim.

| Local acceptance | Expected result | Independent proof |
|---|---|---|
| K3a | Accept matching references for Accepted Pending/Pending and Scanning/Processing work with ready quarantine files, plus every committed sealed artifact including non-current ones. Verify database/file manifest agreement and stream exact sizes/digests. Remain read-only and leave lease fields and bytes intact. | Tester, migrated disposable PostgreSQL and synthetic private files, after Reviewer and before applicable CI. |
| K4a | Reject an inventory-valid stage that omits a PostgreSQL-required file, same-size corruption, invalid links or states, disagreeing DB/disk manifest, missing completed artifact, or unsafe/nonregular file. Fail without writes; do not log payloads or connection details. | Tester, disposable local fixture, after Reviewer and before applicable CI. |

Validate identifiers losslessly before filesystem lookup, keep PostgreSQL bigint IDs as strings, allow recorded zero-length payloads, and never use a logical upload path as a disk lookup. Neither Open uploads, terminal Failed jobs nor uncommitted scan-attempt directories become mandatory references; this does not narrow the broader backup capture set.
