# F-056 · T11.01 — Administrator and support access

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #173](https://github.com/yildizib/codomain/issues/173)

1. Reuse the existing administrator login, email OTP, recovery codes, server-side session and audit subsystems. Add independent administrator management and serialize changes whose outcome could leave no active administrator. Recheck active administrator authority server-side and invalidate sessions and challenges when access is withdrawn.
2. Bind a fresh email OTP to the administrator, current administrator session, support target and recorded reason. Create a time-limited, server-held grant with an explicit end action and a configurable default of 30 minutes.
3. Add a separate administrator support view and read endpoints for the granted customer's sites, drafts, files and versions. Apply the grant on every read, show a persistent support warning, and return to the administrator panel after expiry or exit. Do not issue a customer session or expose credentials, secrets or public draft/preview links.
4. Notify the customer through Dashboard and email. Audit the actual administrator, reason, start, expiry or exit, and inspection actions. Reuse the two-year administrative audit retention.
5. Verify concurrent last-admin protection, support OTP and session binding, read-only direct HTTP authorization, credentials and link exclusion, expiry, notifications and attributed audit using disposable local infrastructure.

The local API reads `CODOMAIN_SUPPORT_DURATION_MINUTES` (default 30, up to the administrator session lifetime). A grant remains subject to the lifetime and current authority of the specific administrator session that opened it.
