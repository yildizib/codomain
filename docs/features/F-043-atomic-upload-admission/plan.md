# F-043 · T07.02 — Atomic upload admission

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #135](https://github.com/yildizib/codomain/issues/135)

Follow the approved [upload rules](../../product.md#an-upload-is-atomic-per-batch), [storage accounting](../../product.md#storage), and [transaction order](../../architecture.md#typeorm-and-concurrency).

- Validate the complete case-sensitive manifest and report all detectable invalid paths and remedies. Resolve only owner-scoped verified hashes, and reject conflicting hash sizes before reserving storage.
- Compare before and after unique bytes separately per account and site. Credit only last-reference removals, including when retained content or trash still references the same bytes. Reserve only positive deltas under the account-capacity lock. Keep staging bytes separate from usage.
- Create a token-bound upload session with the observed draft, revision and lease identity. Pin already verified blobs in the same transaction as the reservation.
- Require first transfer or explicit no-transfer commit before the five-minute boundary. Persist the original processing deadline and release expired reservations. Validate the admission paths in disposable PostgreSQL, including independent last-byte races. Transfer, scanning and commit execution follow in F-044.
