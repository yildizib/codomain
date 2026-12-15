# F-034 · T04.01 — Password identity reference journey

[Task register](../../tasks.md#phase-04--identity-and-authentication) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #109](https://github.com/yildizib/codomain/issues/109) · `codomain-ww7`

Use the approved [account rules](../../product.md#3-account-access-and-security), [capability boundaries](../../architecture.md#2-code-boundaries) and shared REST/SSE conventions from F-033. The groups below are delivery slices of the existing tasks.

1. Identity owns normalized account addresses, current-policy acceptance, password credentials, email verification state and one-time verification/reset links. Keep account and link writes transactional and protect durable delivery intents.
2. Connect the browser and API to shared Identity use cases. Use Redis-backed panel sessions and session-bound CSRF; verified eligibility and session revocation apply to SSE. A password reset invalidates panel sessions without affecting MCP credentials.
3. Send verification and reset messages from the Worker with the established durable execution boundary. Verify neutral reset/resend responses and redaction. Validate flows against disposable PostgreSQL, Redis and local mail.
4. Prove the reference journey in the browser and the critical failure paths, including expired/replaced links, unverified access, login throttling and revocation. Close only after required checks and the owner-confirmed numeric registration, reset and resend rate limits.

T04.02 owns Google sign-in, optional login OTP and expanded session controls. T04.03 owns Super Admin setup and recovery.
