# F-035 · T04.02 — Customer access controls

[Task register](../../tasks.md#phase-04--identity-and-authentication) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #111](https://github.com/yildizib/codomain/issues/111)

Follow the approved [account rules](../../product.md#3-account-access-and-security), [panel authorization](../../architecture.md#3-interfaces-and-identity) and [F-034 reference](../F-034-password-identity/delivery-record.md).

1. Extend the existing Identity capability and the single migration chain. Keep Google subjects unique; allow a Google-only account with no local password. Treat a signed, verified Google email as eligible for new registration with policy acceptance. If that email address already belongs to a different login identity, deny automatic linking. Link only after independent proof of the existing account and protect against subject and account races.
2. Reuse the password session issuance boundary for Google. Require an outstanding, single-use email challenge before session issuance for either method when OTP is enabled. Bind the challenge to the account, sign-in attempt and current credentials; enforce expiry, resend cooldown, replacement and failure limits across concurrent requests. Keep mail secrets out of public errors, audit and queues.
3. Extend Redis panel sessions with remembered lifetime, account-scoped inventory and atomic admission. Preserve live F-034 sessions and invalidation semantics across upgrade. At the account limit, require the authenticated customer to choose a session to terminate; then revoke that session and its SSE connection as part of admission. Do not revoke MCP credentials.
4. Add attributable sign-in history and device and repeated-password-failure notifications. Surface owner-only management and alerts in the panel. Reuse the reliable mail boundary.
5. Verify the old password journey, mock-provider OIDC validation, wrong-account and replay denial, OTP retry and resend boundaries, limits under concurrency, remember-me expiry, notification scope and immediate SSE revocation. Use a disposable PostgreSQL/Redis/Mailpit fixture and an Android browser acceptance pass.

F-036 owns local administrator setup and emergency recovery. Reuse customer-independent verification rules where they have the same semantics; keep administrator identities and authorization separate.
