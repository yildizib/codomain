# F-036 · T04.03 — Bootstrap local administration

[Task register](../../tasks.md#phase-04--identity-and-authentication) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #115](https://github.com/yildizib/codomain/issues/115)

Follow the [setup and recovery baseline](../../product.md#setup-and-recovery) and the [Identity architecture](../../architecture.md#3-interfaces-and-identity).

1. Keep administrator credentials, session authorization and administrative audit separate from customer accounts. Use the existing Identity capability, TypeORM migration chain, and Worker image for host-only commands.
2. Exchange a one-use bootstrap token for a setup-only grant with the original 30-minute deadline. Complete the setup against persisted state under transaction locks; replays, expired grants and setup grants passed to administrator routes must be denied.
3. Stage and test encrypted SMTP settings before activating them. Verify the proposed administrator address by a separate email OTP. Finalize setup once, activate SMTP and present ten hashed single-use recovery codes once. Preserve the previous active mail settings if a repair fails.
4. Require local password and email OTP for normal administrator sign-in. Verify emergency access using a password and one recovery code while SMTP is unavailable. Audit bootstrap, setup, recovery and SMTP repairs without storing secrets in audit records.
5. Verify critical denial and concurrency paths on disposable PostgreSQL, Redis and SMTP, the setup and recovery journeys on Android Chrome, and the full candidate against the required fixed-head CI and changed-line coverage rules.
