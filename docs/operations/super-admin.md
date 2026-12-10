# Super Admin role provisioning

A trusted database operator can grant or revoke the role for a specific existing account. Verify the account identifier independently before executing the command. Never identify the target by email matching or expose this operation through a customer interface. Use a restricted PostgreSQL operator connection and replace the example identifier with the verified decimal account ID.

```sql
BEGIN;
UPDATE accounts SET role = 'super_admin'
WHERE id = 123 AND verified_at IS NOT NULL
RETURNING id, role;
COMMIT;
```

Confirm exactly one row was returned. No row means the account does not exist or is unverified; do not create or verify an account through this procedure. To revoke, use `UPDATE accounts SET role = 'customer' WHERE id = 123 RETURNING id, role;` in an operator transaction. Existing sessions are checked against the current role and active account state. The migration grants no roles.

### Existing custom-domain access

An operator may grant or revoke access independently of billing. Using a trusted
PostgreSQL administrative connection, set the specific account's entitlement:

```sql
UPDATE accounts SET custom_domain_entitled = true WHERE id = <account_id>;
-- Set false to revoke future requests and verification.
```

Configure `CUSTOM_DOMAIN_INGRESS_IPS` as comma-separated ingress IPv4/IPv6
addresses and `CUSTOM_SUBDOMAIN_CNAME` as the canonical DNS hostname. Unset
settings are displayed as unavailable. Set `CUSTOM_DOMAIN_DNS_SERVERS` to one to
three trusted recursive resolver IP addresses; missing or invalid settings leave
verification unavailable. No customer-provided resolver is accepted. MCP uses a
dedicated egress bridge; Docker does not restrict it to DNS. Where supported,
restrict MCP outbound traffic to those resolver addresses on UDP/TCP port 53. Verified custom domains remain Pending
until a separate TLS and publication workflow is delivered.
