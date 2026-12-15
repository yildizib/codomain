# F-044 · T07.03 — Verify and commit uploads

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #138](https://github.com/yildizib/codomain/issues/138)

Follow the approved [upload rules](../../product.md#an-upload-is-atomic-per-batch) and [commit and cleanup boundaries](../../architecture.md#commit-and-cleanup). Keep the MCP transport stateless and authenticate each transfer and resume.

- Stage only manifest-selected files under server-owned upload and hash paths. Reject mismatched lengths and hashes. Resume with the issuing active token and retain complete verified files without resetting either deadline.
- Keep unverified bytes private. Verify permitted content and require a clean response from the independently updated ClamAV service. Keep scanner unavailability retryable until the original deadline; reject infections, clean up and record and notify the affected customer and Super Admin.
- Use explicit idempotent commit and a durable operation. Recheck authority, draft and lease identity, revision, reference counts and scope limits under the approved lock order. Publish all draft references and the operation outcome atomically after clean bytes are ready.
- Test interruption, cancellation, revocation during scanning and changed quota references. Verify the last clean draft remains readable and temporary bytes and reservations are reclaimed.
