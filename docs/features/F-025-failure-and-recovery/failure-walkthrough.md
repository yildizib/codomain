# F-025 · T01.02a — Failure walkthrough

[Plan](plan.md) · [Checklist](tasks.md) · [Runtime checks](runtime-checks.md) · [Architecture](../../architecture.md) · [Ownership map](../F-024-ownership-and-contracts/ownership-map.md)

This walkthrough names, for upload, publication, rollback, full restore and scoped restore, the authoritative record, the commit point, the locks and the outcome when a step is interrupted. It adds no behavior: the rules are in [drafts and uploads](../../architecture.md#5-drafts-and-uploads), [publication and rollback](../../architecture.md#6-publication-and-rollback), [background work](../../architecture.md#8-background-work-and-events) and [backup and recovery](../../architecture.md#10-backup-and-recovery). Whether a step is checked at run time is assigned in the [runtime checks](runtime-checks.md).

## 0. Rules for every walkthrough

- PostgreSQL is authoritative for metadata, references, pointers, restrictions, usage and operation records. Redis holds execution state only.
- A critical change writes its operation and dispatch record in the same transaction. Submission to Redis follows the commit. A reconciler resubmits undispatched work ([reliable dispatch](../../architecture.md#reliable-dispatch)).
- No transaction is held during an upload, scan, SMTP exchange, backup or file copy ([TypeORM and concurrency](../../architecture.md#typeorm-and-concurrency)).
- A process that dies inside a transaction rolls it back. A process that dies after a commit but before its response leaves the caller without the result; the caller replays the same idempotency key and receives the recorded result.
- Each outcome is persisted before it is acknowledged. A redelivered job finds the completed outcome and only cleans up.

**Lock order.** Take only the ranks a step needs, always ascending, and never go back. The ranks are those of [TypeORM and concurrency](../../architecture.md#typeorm-and-concurrency); the tables below write them as R1 to R9.

| Rank | Rows |
| --- | --- |
| R1 | Operation or idempotency record |
| R2 | Account capacity (one row per account, in ID order) |
| R3 | Account restriction, token and support-grant rows (shared for mutations, exclusive for revocation and suspension) |
| R4 | Sites in ID order |
| R5 | Draft, then lease |
| R6 | Version rows |
| R7 | Publication state |
| R8 | Upload session, reservation, blob, file reference and link records |
| R9 | Appended dispatch, audit, activity, notification and recovery entries |

## 1. Upload batch

Owner: Content, with capacity rules from Usage. The reservation and the staged files are the only state before the final commit. The last clean draft is never touched until U7 commits.

| Step | Authoritative record and commit point | Locks | Interrupted before the commit | Interrupted after the commit | Retry and cleanup |
| --- | --- | --- | --- | --- | --- |
| U1 Preflight | Upload session and reservation, bound to account, site, draft, revision, lease generation and issuing token. The commit is the reservation. The session also records references to every already stored file it will use. | R1, R2, R3 shared, R4, R5, R8 | Nothing exists. | The reservation exists and the caller has no upload ID. A replay of the same key and manifest returns the session; otherwise it expires after five minutes. | A changed manifest under the same key is rejected. A replay never moves the deadline. The Worker expires sessions and releases reservations. |
| U2 Transfer | The persisted 30-minute processing deadline starts with the first byte; one short transaction records each verified file. | R8 (session row only) | The file is partial or unrecorded and restarts on resume. | The verified file is kept. | Resume uses the original active token and upload ID, and rechecks revision and lease. The deadline does not change. The Worker removes staging after failure, cancellation or timeout. A disconnect alone cancels nothing. |
| U3 Commit request | Operation and dispatch records; the session moves from open to committing. If no bytes were missing, the 30-minute clock starts here. | R1, R8, R9 | The session is still open; the caller retries within the deadline. | The reconciler submits the dispatch. | The same key returns progress or the result. |
| U4 Claim | Conditional change of the operation from queued to running, with a claim token and expiry. | R1 | The queue redelivers. | A duplicate delivery is a no-op. A stale claimant fails the claim check at U7. | The reconciler resubmits work whose claim expired. |
| U5 Verify and scan | None. Digests, content policy and ClamAV results are recomputed. | None | The step is repeated; it only reads. | The step is repeated. | A scanner outage delays work until the deadline and never passes a file. Retries never extend the deadline. A rejection releases the reservation (see U7). |
| U6 Promote | One blob per account and SHA-256, moved atomically on the same volume before any reference is committed. | None for the move | The files remain staged. | Unreferenced blobs may exist; a partial file never does. | Promotion is idempotent by digest. Orphan cleanup follows the protocol below. |
| U7 Final commit | The draft snapshot pointer, revision, usage and operation outcome change together. The first clean change also issues the draft link through the Publishing port. | R1, R2, R3 shared, R4, R5, R8, R9 | The previous clean draft is intact; redelivery repeats U5 to U7. | The draft is updated; redelivery sees the outcome and only cleans up. | The commit rechecks claim, token, restrictions, lease generation, revision and deadline, and recomputes both deltas. A stale, rejected or cancelled batch releases its reservation once in one transaction, records the outcome and keeps the last clean draft. The Worker deletes staging after the commit. |

**Orphan cleanup.** Cleanup takes R2 for the account, rechecks live references, drafts, trash and the references held by sessions, marks the blob, commits, removes the file and then removes the record. A committed reference never points at a missing file. A race with U7 on the same hash is resolved by R2.

**Revocation during an upload.** U7 holds R3 shared. Revocation, deactivation or suspension updates R3 exclusively, then cancels work in later transactions. The upload either commits before the revocation or is rejected; there is no window between a recheck and the commit. Expiry and cancel jobs find candidates without locks, then lock in rank order, and never start from the reservation row. A lease release or expiry fences the old writer by generation.

## 2. Publication

Owner: Publishing. Capture and public selection are separate durable steps ([publication](../../architecture.md#6-publication-and-rollback)). The commit points are the same whether a request runs them synchronously or through a job.

| Step | Authoritative record and commit point | Locks | Interrupted before the commit | Interrupted after the commit | Retry and cleanup |
| --- | --- | --- | --- | --- | --- |
| P1 Capture and retain, one transaction | A new version with its snapshot entries and preview, the rotated draft, the retired old link and lease, and any oldest eligible non-live version moved to trash. An unchanged draft reuses its retained version and stops here. An SEO analysis dispatch is recorded in the same transaction. | R1, R2, R3 shared, R4, R5, R6, R7 (read: the live version is protected), R8, R9 | Draft, versions and live selection are unchanged. | The version and preview exist; live is unchanged; a replay returns them. | A draft rotated under an in-flight upload makes that upload stale; it fails at U7 and releases its reservation. Trash expiry later removes the version permanently (section 6). |
| P2 Prepare | None. Verifies snapshot references and content availability. | None | Nothing changed. | Nothing changed. | On failure the version and preview remain and the previous live version keeps serving. |
| P3 Publish | The live pointer and publication record change, and only the selected version's preview expires. This commit changes what visitors see. | R1, R3 shared, R4, R6, R7, R8, R9 | The previous publication and its preview access are unchanged. | The new version is live; a replay returns success. | The same key never creates a second publication. No proxy configuration is regenerated; the resolver reads current state per request. |

R2 is taken by P1 because capture and eviction change reference sets that a concurrent upload counts. P3 changes no reference or capacity and does not take it.

## 3. Rollback and reset

Rollback is a new choice of an existing version, not a new snapshot.

| Variant | Steps | Commit point | Interrupted before | Interrupted after |
| --- | --- | --- | --- | --- |
| Rollback keeping the draft (default) | P2, then P3 with a retained target | P3 | Previous live remains. | Target is live; the draft is untouched; no preview is created for the replaced live version. |
| Save a version, replace the draft, and roll back or reset | 1. The caller chooses to save, discard or cancel; until then nothing changes. 2. Resolve the target to a stable version ID and verify its content. 3. Under the capture lock, check capacity and the normal eviction candidate; if saving would remove the target, reject before allocating a number, rotating, trashing or publishing. 4. In one transaction: save as in P1, replace the draft from the target, retire the old link and lease, and for rollback switch live as in P3. | The single transaction | Nothing changed: no new number, no new draft, no change to live. | Everything applied; a replay returns the result. |
| Discard and continue | The same transaction without the save | The single transaction | Nothing changed. | Draft replaced. |

Locks for the single transaction are R1, R2, R3 shared, R4, R5, R6, R7, R8 and R9, the same as P1. A failure at any point in it changes nothing, so "saved and replaced but not published" is not an outcome.

## 4. Full restore

Owner: Operations, run through the CLI. Targets: 24-hour RPO and 8-hour RTO. Restore log and closed state live outside the database and volumes being replaced ([restore sequence](../../architecture.md#restore-sequence)). Redis is never restored. The log records the operation, operator, recovery point, step and result, and is imported into audit after the switch-over. Only one full restore is open at a time; the log shows it.

| Step | Commit point | Interrupted before | Interrupted after | Retry and cleanup |
| --- | --- | --- | --- | --- |
| F1 Authenticate, choose the date, preview impact | Log entry; read-only | Nothing changed. | Nothing changed. | Rerun. |
| F2 Classify the target; take an incremental or full backup unless the target is verified empty | A verified backup manifest | A partial set is unusable; the restore does not proceed. | The backup is reused. | A failure stops the restore. An inaccessible volume is not empty. |
| F3 Close serving and writes; drain workers | The closed state, kept outside the database | The system is still open. | The closed state persists across a restart. | Visitors and the API receive the maintenance response. |
| F4 Resolve the full and incremental chain; verify checksums, images and key versions | Log entry; read-only | Rerun. | Rerun. | A failure leaves the target untouched. |
| F5 Restore database and files into an isolated working area | The working area, which is not authoritative | Discard and rebuild it. | Discard and rebuild it. | The operator removes the area after the outcome. |
| F6 Apply current deletion records; remove deleted content | Working-area transactions; rows first, then files | Rerun; each entry applies idempotently. | Rerun. | Unavailable or inconsistent records hold the restore and nothing is exposed. |
| F7 Apply current security records; reject superseded credentials | Working-area transactions | Rerun. | Rerun. | A gap closes the affected access. |
| F8 Validate hostnames, references, publication, usage and links; migrate to the target release | A validation report | The previous state is preserved. | The previous state is preserved. | Never reassign an occupied hostname. Invalidate all restored draft and preview links. Raise every site's next version number to the highest of the restored value, the current value and the numbers in deletion records. Bump lease generations, end upload sessions, release reservations, and mark uncertain operations unknown and not retried. |
| F9 Switch over | One atomic change of the active database and content volume, recorded in the log | The old state stays active and access stays closed. | The new state is active and access stays closed. | The previous volumes are kept until acceptance. Rollback is the reverse switch. |
| F10 Fresh Redis, rebuilt caches, sign-in required | Dispatch records in the restored database | The reconciler resubmits only verified repeatable work. | The same. | Old mail, OTPs and unknown-outcome operations are never replayed. |
| F11 Verify access and content, reopen, record the result | The closed state is cleared and the log entry completes | Access stays closed; the log decides how to resume. | The system is open. | Record the recovery point, data loss, duration and result. Remove the working area and old volumes by retention. |

Anything committed after the recovery point is gone, including idempotency records. A client replaying an old key executes again against the restored state; revision and lease checks reject stale writes.

## 5. Scoped restore

Owner: Operations, run from the Super Admin panel for an account, site or version. It requires password and OTP, the Phase 11 controls and the Phase 12 recovery work (K20). It never changes unrelated accounts, audit rows or current restrictions, and it does not end unrelated sessions. A scoped restore replaces the selected scope; it does not merge. A result above a current limit is allowed and shown as overage.

| Step | Commit point | Locks | Interrupted before | Interrupted after | Retry and cleanup |
| --- | --- | --- | --- | --- | --- |
| S1 Request, preview impact and what will be lost | Operation and audit rows in the live database | R1, R9 | Nothing exists. | Resumable. | The operation key makes the request idempotent. |
| S2 Back up the current state | A verified backup manifest | None | As F2. | As F2. | A failure stops the restore. |
| S3 Isolate the scope | Two steps, as for revocation ([TypeORM and concurrency](../../architecture.md#typeorm-and-concurrency)). Step 1 commits the separate restore restriction on the account or site, the operation step and the audit entry. Step 2, in later short transactions with sites in ID order, bumps the lease generation, cancels pending uploads, releases their reservations and records the operation step and audit. | Step 1: R1, R3 exclusive (account) or R3 shared and R4 (site), R9. Step 2: R1, R2, R4, R5, R8, R9 | Nothing changed. | After step 1 the restriction is in force and U7 rejects new commits, but leases and pending uploads may remain. The operation step shows step 2 as not done and the reconciler resumes it; S4 does not start before it is recorded. The restriction stays and is never cleared automatically. | Clearing it never clears another restriction. The customer sees the temporary-unavailability page; other accounts are unaffected. |
| S4 Restore into the isolated working area | The working area | None | Discard and rebuild. | Discard and rebuild. | Extract only the ownership boundary and its dependencies. |
| S5 Apply current deletion records, then security records, to the scope | Working-area transactions | None | Rerun. | Rerun. | A deleted object cannot be restored; the preview and result state what was removed. Raise the version-number high-water mark as in F8. |
| S6 Copy needed blobs into the account store, verified and atomic | None | None | Unreferenced blobs may exist. | Orphan cleanup, as in section 1. | The copy holds session references so cleanup cannot remove it. |
| S7 Replace the scope in the live database | One transaction: the scope is replaced and usage recomputed. Draft and preview links in scope are invalidated. | R2, R3, R4, R5, R6, R7, R8 in ID order, with R1 and R9 | The state is unchanged and still restricted. | The scope is replaced and still restricted. | The transaction rechecks operator authority, the restriction, the recovery record head, hostname availability and references. A conflict fails it and leaves the previous state. |
| S8 Verify, lift only the restore restriction, record the outcome | One transaction: the restriction change, the operation outcome, the audit entry and its pending recovery entry | R1, R3 exclusive (account) or R3 shared and R4 (site), R9 | The scope stays restricted until resumed. | The scope is open. | Record recovery point, data loss, duration and result. Remove the working area. |

Rollback before S7 commits is automatic: nothing changed. After S7, the S2 backup is the rollback source; the method is verified in T12.04.

## 6. Recovery records

Deletion and security records go through the `RecoveryLedger` port, owned by Operations and written by the module that changes the record ([ownership map](../F-024-ownership-and-contracts/ownership-map.md#3-shared-ports)). The independent-storage adapter arrives in T12.02. Before it, entries stay pending in PostgreSQL and are not protected against server loss. API and MCP never need NFS; only the Worker appends.

| Change | Order | Why |
| --- | --- | --- |
| Restriction, revocation, deactivation, suspension, password change, consumed recovery code | 1. The business transaction commits the change and its pending entry. 2. The Worker appends the entry to independent storage after commit. 3. The entry is marked protected. | Enforcement is never delayed. A reconciler finishes the append after a crash. |
| Lift | The same order. | A lost lift leaves the restored state restricted, which is safe. |
| Permanent deletion | 1. The transaction commits an irreversible purging state and its pending entry. Access and restore end at once. 2. The Worker appends. 3. Rows and bytes are destroyed after the entry is protected. 4. Complete. | An entry for a deletion that did not happen would destroy data at restore. Destroying before protection would let a restore revive it. |

- Entries are ordered and idempotent. Never append inside an open transaction. An entry carries no credential, content, email or hostname; a version deletion also carries the version number.
- While independent storage is unavailable, changes take effect and show as pending protection. A change still pending when the server is lost can be undone by a restore.
- Restore applies deletions first, then security entries, before any access, in order and idempotently. An entry for a subject that does not exist in the restored state is ignored but kept. A credential older than an invalidation is rejected. An unreadable or incomplete record holds the affected scope closed, or the whole restore if the scope cannot be bounded. Restore never appends lifts and never rewrites the record.
- A restore invalidates every restored draft and preview link in its scope. Implicit invalidations (publish, rotation, rename, trash) therefore need no entry; explicit revocations are recorded.

## 7. Interruption summary

| Interrupted at | Customer-visible result | State kept |
| --- | --- | --- |
| Any upload step before U7 | The batch is not applied; the caller resumes or retries | Last clean draft; reservation released at expiry or failure |
| After U7 | The new draft is current | Staging cleaned by the Worker |
| Capture before commit | Nothing changes | Draft, versions and live selection |
| Publish before commit | The previous version keeps serving | Prior publication and preview |
| Rollback with save before commit | Nothing changes | Draft, versions and live selection |
| Full restore before F9 | Access stays closed; the old state is active | Old volumes; the working area is discarded |
| Full restore after F9 | The new state is active but closed | Old volumes until acceptance |
| Scoped restore before S7 commit | The scope stays restricted and unchanged | Live data and the S2 backup |
| Scoped restore after S7 commit | The scope is replaced and stays restricted until S8 | The S2 backup |
