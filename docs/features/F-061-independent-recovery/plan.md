# F-061 · T12.02 — Protect independent recovery state

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [#183](https://github.com/yildizib/codomain/issues/183)

1. Verify that the configured independent destination is an actual NFS mount. Reject a local directory exposed through a container bind after the host mount disappears.
2. Create a consistent PostgreSQL recovery point with the immutable files it references. Publish verified full and incremental chains with checksums and retention. Keep Redis and application keys out of backup data.
3. Protect the latest deletion and security changes independently of dated backups. Preserve ordered, idempotent writes and detect missing records, including the ledger tail, before allowing restoration to reopen access.
4. Publish successful backup status only after verification. Surface mount and integrity failures to the operator.
5. Rehearse failure paths using disposable infrastructure. Real NFS, external services and VPS acceptance remain tracked in [#162](https://github.com/yildizib/codomain/issues/162).
