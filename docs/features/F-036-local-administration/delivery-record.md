# F-036 · T04.03 — Delivery

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #115](https://github.com/yildizib/codomain/issues/115)

Work started on `feat/115-local-administration` from verified `develop` at `6d2fa0d3e67aa170e5a77e29fd1de6f503d90ee7`, the accepted F-035 implementation.
The branch was fast-forwarded to `eeae5fed26357ce0c924332826cf08d16ce22345`, which records F-035 acceptance.

## Local operation

Run the TypeORM migration before starting the updated services. From the host, issue a setup token in the Worker container:

```sh
docker compose -f deployment/local/compose.yml --profile tools exec -T worker \
  node apps/worker/dist/admin-bootstrap.js
```

Open `/admin/setup` on the panel origin and enter the token. Its setup grant expires at the original 30-minute deadline. Test the bundled relay or a TLS/STARTTLS external service, then verify the administrator address with the separate email code. Save the ten recovery codes when shown. Sign in at `/admin` with an email code or, during an SMTP outage, a recovery code. A recovery code used for sign-in cannot be reused.

From the host, pass a valid SMTP settings JSON document on standard input with the verified administrator address as the argument:

```sh
docker compose -f deployment/local/compose.yml --profile tools exec -T worker \
  node apps/worker/dist/admin-smtp-repair.js admin@example.test < smtp-settings.json
```

Set `connection.kind` to `local` to explicitly restore the bundled relay, or choose `external` with `host`, `port`, `transport` (`tls` or `starttls`), and optional `auth`. Supply `sender.name`, `sender.address`, and `connectionTimeoutMs`; `replyTo` is optional. The CLI tests delivery and changes the encrypted active configuration only on success. Mail delivery uses the active configuration without falling back on transport errors.

Fresh databases deny new customer registration and sign-in until administrator setup completes. Existing installations with customer records retain their access through the migration and can run administrator setup afterward.

Identity owns administrator credentials and the setup grant. Communications owns the active encrypted SMTP settings, and Operations owns the append-only administrative audit. Setup activates SMTP and records the audit through transaction-scoped ports, so the administrator account, recovery digests, and active configuration commit together.

## Verification in progress

- Disposable run `codomain-check-3d34370041e5474b90ec782d612bf951` passed the initial bootstrap claim race and F-034/F-035 HTTP regressions. The wrapper verified cleanup. The later setup, normal sign-in, recovery and repair paths require their own candidate evidence.
- Disposable run `codomain-check-cb5ec9dc34eb42a6acd6ae8f52436fb4` passed the restricted setup grant, concurrent one-use exchanges, SMTP test and email OTP, normal sign-in OTP, emergency recovery with SMTP stopped, CLI SMTP repair, and F-034/F-035 regression checks. Cleanup verified.
