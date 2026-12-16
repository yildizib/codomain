# F-062 · T12.03 — Demonstrate full recovery

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [#185](https://github.com/yildizib/codomain/issues/185)

1. Record a durable recovery operation and close production ingress outside the target database and volumes. Prove an empty target before skipping its pre-restore backup.
2. Pin independent recovery storage, verify the selected chain and witness, and materialize the PostgreSQL dump and files in an isolated target. Use new Redis state.
3. Reconcile current deletion and security records through TypeORM. Preserve version counters, invalidate restored links, and retain the access fence when continuity cannot be verified.
4. Verify publication, account and site isolation, and explicitly safe jobs. Switch the database and content target together while retaining prior state for rollback.
5. Rehearse empty and occupied targets, unavailable storage and failures before or after switching. Record elapsed time and produce a clean-VPS measurement procedure for [#162](https://github.com/yildizib/codomain/issues/162).

## Restore admission

- A failed target inspection is unavailable evidence. A target is empty only when its deployment state and database/content resources are all verified absent.
- Verify the current ledger against its independently protected witness before applying data changes or opening ingress. A fingerprint generated from the restore input alone is insufficient.
- Never restore Redis, pending login challenges, or ambiguous external delivery. The previous target remains intact until the restored target is accepted.
