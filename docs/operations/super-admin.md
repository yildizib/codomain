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
