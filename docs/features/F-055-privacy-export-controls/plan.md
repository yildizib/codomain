# F-055 · T10.03 — Privacy and export controls

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #171](https://github.com/yildizib/codomain/issues/171)

1. Require fresh identity proof and an email OTP to schedule owner deletion. Persist the deadline in PostgreSQL. Block customer mutations and delivery while retaining Dashboard reads, export and OTP cancellation. Take sites offline, invalidate shared links and deactivate MCP credentials in the deletion transaction. Cancellation leaves those changes in place.
2. Process due accounts through the Worker. Protect independent deletion evidence before removing account data and cancelling exports. Verify interruption and retry at the deadline.
3. Use a purpose-bound email OTP for exports. Enforce the account allowance, prepare a private ZIP and JSON from permitted data and serve it only to the signed-in owner before the earlier of archive expiry and account deletion.
4. Deny an obsolete archive as soon as export restrictions change. Rebuild the narrowed archive under the same request and deadline. Verify administrator integration under F-059.
5. Verify authorization, expiration, cancellation, race handling and cleanup using disposable PostgreSQL, Redis, TLS and Mailpit. Use the exact PR head for CI.
