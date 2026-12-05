# ADR 0011: Dashboard password recovery

**Status:** Accepted

## Context

Verified customers can sign in regardless of account status under [ADR 0006](0006-shared-access-rules-and-activity.md). Customers who lose their password need to recover dashboard access through the mailbox they verified. Web already uses a configured public dashboard origin and SMTP transport for verification. PostgreSQL stores account credentials and dashboard sessions. The case-insensitive sign-in identifier cannot establish the original SMTP recipient because the mailbox local part can be case-sensitive.

## Options considered

- Extend the existing dashboard and SMTP configuration or introduce a separate identity or mail provider.
- Keep a single expiring reset token per account or maintain multiple outstanding tokens in a separate recovery store.
- Invalidate dashboard sessions transactionally when replacing the password or leave them usable until normal expiry.

## Decision

Keep case-insensitive sign-in lookup. On registration and verification resend, persist the case-preserved SMTP recipient together with the current verification digest and expiration, and address the message to that single mailbox. Confirm the current unexpired digest under the account lock. Set the initial email verification timestamp, promote the recipient bound to the digest, and consume the pending verification state in one transaction. A previously issued signup token whose recipient was never recorded can still complete signup verification. That confirmation does not establish a recovery recipient.

A verified customer without a recorded recovery recipient retains sign-in and dashboard access in either account status. To enroll a recovery mailbox, require a valid dashboard session and the current password. The case-preserved recipient must have the same normalized identifier as the account. Recheck the password hash, session and missing recipient under the account lock before replacing the pending recipient and digest. Deliver the confirmation to the persisted recipient after commit. Confirm only the current unexpired enrollment digest and its attached recipient, consume them and store that recipient atomically. Enrollment preserves the original verification timestamp, account status and policy consents. A new request can replace a pending enrollment until confirmation succeeds. A later retry cannot replace a confirmed recovery mailbox.

Web accepts signed-out reset requests for verified customers in either account status with a confirmed recovery recipient. It returns the same public response for an eligible request, an unknown or unverified address, an account without a confirmed recovery recipient, a request inside the account cooldown, and a delivery failure. Send that response before account lookup or lock acquisition. Keep recovery issuance, delivery and redemption in a dedicated module within Web. Use the existing SMTP configuration and send only to the account's confirmed recovery recipient. Apply recovery delivery time limits independently of registration and verification. Build the link from the configured public dashboard origin. Opening a link presents a form without changing credentials. Password replacement requires a same-origin submission and uses the existing registration password limits and password hashing.

Store one current reset token digest and its expiry per account. Generate the token with cryptographic randomness and admit issuance under a short, persisted per-account cooldown. An admitted issuance replaces the previous token atomically. Attempt bounded delivery outside the request response and database transaction. A later request can retry after a delivery failure. Any cleanup following a failure must match the failed token digest so it cannot clear a newer token. Keep raw reset tokens out of persistence and application logs.

Look up a current unexpired digest before computing the replacement password hash asynchronously outside the transaction. Lock the owning account, then recheck the digest and expiry with the database clock before updating. Commit the password replacement, token consumption, and deletion of the account's dashboard sessions together. A repeated, expired, or superseded token cannot replace the password. A rejected password leaves an otherwise usable token available. The customer signs in with the replacement password after completion.

Sign-in verifies the credential used to create the session while holding the same account lock. Dashboard writes that rely on a session lock the owning account before checking that the session still exists and has an expiry later than the current database clock. A write that acquires the lock after recovery or session expiry must reject that session. Recovery does not alter account status, email verification, policy consents or MCP credentials. The active and inactive rules for existing MCP credentials and the selected-publication offline action continue to follow [ADR 0006](0006-shared-access-rules-and-activity.md).

## Consequences

Password recovery is delivered through the existing Web and PostgreSQL boundaries. An existing verified account needs the enrollment step when its original delivery recipient is unavailable. The migration preserves verified status and leaves the recovery recipient empty for those accounts. A Web restart or SMTP outage can interrupt an in-flight delivery. A customer can request another link once the cooldown permits it. A successfully used reset link invalidates dashboard sessions across Web instances. Recovery pages use no-store and no-referrer directives to limit credential exposure.
