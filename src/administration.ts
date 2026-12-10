import { DataSource, EntityManager } from "typeorm";
import { AllocationAuth, SubdomainError } from "./subdomains";
import { observeReplay } from "./activity";

const idPattern = /^[1-9][0-9]{0,18}$/;
type Auth = AllocationAuth | { kind: "super_admin"; sessionHash: string };

async function identity(m: EntityManager, auth: Auth, target?: string) {
  const [identity] =
    auth.kind === "mcp"
      ? await m.query(
          "SELECT account_id FROM mcp_credentials WHERE id::text=$1",
          [auth.credentialId],
        )
      : await m.query("SELECT account_id FROM sessions WHERE token_hash=$1", [
          auth.sessionHash,
        ]);
  if (!identity || (target !== undefined && !idPattern.test(target)))
    throw new SubdomainError("forbidden");
  const actor = String(identity.account_id);
  const ids = [...new Set([actor, ...(target ? [target] : [])])].sort((a, b) =>
    BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0,
  );
  const accounts = await m.query(
    "SELECT id::text,status,role,verified_at FROM accounts WHERE id::text=ANY($1::text[]) ORDER BY id FOR UPDATE",
    [ids],
  );
  const account = accounts.find((a: { id: string }) => a.id === actor);
  if (
    !account ||
    account.status !== "Active" ||
    !account.verified_at ||
    (auth.kind === "super_admin" && account.role !== "super_admin")
  )
    throw new SubdomainError("forbidden");
  if (auth.kind === "mcp") {
    const [credential] = await m.query(
      "SELECT id FROM mcp_credentials WHERE id::text=$1 AND account_id=$2 AND token_hash=$3 AND state='Active' FOR UPDATE",
      [auth.credentialId, actor, auth.tokenHash],
    );
    if (!credential) throw new SubdomainError("forbidden");
  } else {
    const [session] = await m.query(
      "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
      [auth.sessionHash, actor],
    );
    if (!session) throw new SubdomainError("forbidden");
  }
  return { actor, accounts };
}

export async function changeAccountStatus(
  db: DataSource,
  sessionHash: string,
  target: string,
  state: "Active" | "Inactive",
) {
  return db.transaction(async (m) => {
    const { actor, accounts } = await identity(
      m,
      { kind: "super_admin", sessionHash },
      target,
    );
    const account = accounts.find((a: { id: string }) => a.id === target);
    if (!account) throw new SubdomainError("forbidden");
    if (account.status !== state) {
      await m.query("UPDATE accounts SET status=$2 WHERE id=$1", [
        target,
        state,
      ]);
      await m.query(
        "INSERT INTO account_history(account_id,previous_state,new_state,actor,source) VALUES ($1,$2,$3,$4,'super_admin')",
        [target, account.status, state, actor],
      );
    }
  });
}

export async function changeDomainStatus(
  db: DataSource,
  auth: Auth,
  domainId: string,
  state: "Active" | "Inactive" | "Removed",
) {
  if (
    !idPattern.test(domainId) ||
    (auth.kind !== "super_admin" && state === "Active")
  )
    throw new SubdomainError("forbidden");
  return db.transaction(async (m) => {
    const [candidate] = await m.query(
      "SELECT account_id::text FROM domains WHERE id::text=$1",
      [domainId],
    );
    if (!candidate) throw new SubdomainError("forbidden");
    const { actor } = await identity(m, auth, candidate.account_id);
    if (auth.kind !== "super_admin" && actor !== candidate.account_id)
      throw new SubdomainError("forbidden");
    const [site] = await m.query(
      "SELECT s.id,s.current_version_id FROM sites s JOIN domains d ON d.site_id=s.id AND d.account_id=s.account_id WHERE d.id::text=$1 AND d.account_id=$2 FOR UPDATE OF s",
      [domainId, candidate.account_id],
    );
    if (!site) throw new SubdomainError("forbidden");
    const [domain] = await m.query(
      "SELECT state,source FROM domains WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
      [domainId, candidate.account_id],
    );
    if (
      !domain ||
      (state === "Active" && domain.source !== "platform") ||
      (domain.state === "Removed" && state !== "Removed")
    )
      throw new SubdomainError("forbidden");
    if (domain.state === state) {
      if (auth.kind !== "super_admin")
        await observeReplay(
          m,
          actor,
          auth.kind === "mcp" ? auth.credentialId : null,
          auth.kind,
          "domain_change",
          "domain",
          domainId,
        );
      return;
    }
    const source = auth.kind;
    await m.query("UPDATE domains SET state=$2 WHERE id::text=$1", [
      domainId,
      state,
    ]);
    if (state === "Removed")
      await m.query(
        `INSERT INTO certificate_retirements(domain_id) SELECT $1 WHERE EXISTS (SELECT 1 FROM custom_certificates WHERE domain_id=$1) OR EXISTS (SELECT 1 FROM certificate_install_operations WHERE domain_id=$1) ON CONFLICT DO NOTHING`,
        [domainId],
      );
    await m.query(
      "INSERT INTO domain_history(domain_id,previous_state,new_state,actor,source) VALUES ($1,$2,$3,$4,$5)",
      [domainId, domain.state, state, actor, source],
    );
    if (state !== "Active") {
      const [changed] = await m.query(
        "WITH changed AS (UPDATE publications SET state='Offline' WHERE domain_id::text=$1 AND site_id=$2 AND state='Online' RETURNING domain_id) SELECT domain_id FROM changed",
        [domainId, site.id],
      );
      if (changed)
        await m.query(
          "INSERT INTO publication_history(approval_id,domain_id,version_id,actor,source,previous_state,new_state,previous_version_id) VALUES (NULL,$1,$2,$3,$4,'Online','Offline',$2)",
          [domainId, site.current_version_id, actor, source],
        );
    }
  });
}

export async function accountUsage(db: DataSource, accountId: string) {
  const [usage] = await db.query(
    `SELECT
    (SELECT count(*)::text FROM domains WHERE account_id=$1 AND source='platform' AND state IN ('Active','Inactive')) AS platform_domains,
    (SELECT count(*)::text FROM domains WHERE account_id=$1 AND source='custom_domain' AND state <> 'Removed') AS custom_domains,
    (SELECT count(*)::text FROM domains WHERE account_id=$1 AND source='custom_subdomain' AND state <> 'Removed') AS custom_subdomains,
    (SELECT count(*)::text FROM site_versions v JOIN sites s ON s.id=v.site_id WHERE s.account_id=$1 AND v.removed_at IS NULL) AS retained_versions,
    ((SELECT COALESCE(sum(f.size::numeric),0) FROM upload_files f JOIN upload_sessions u ON u.id=f.upload_id WHERE u.account_id=$1 AND f.ready) +
     (SELECT COALESCE(sum((item->>'size')::numeric),0) FROM sealed_artifacts a JOIN upload_operations o ON o.id=a.operation_id JOIN upload_sessions u ON u.id=o.upload_id CROSS JOIN LATERAL jsonb_array_elements(a.manifest) item WHERE u.account_id=$1))::text AS recorded_content_bytes`,
    [accountId],
  );
  return usage;
}

export async function changeAllowance(
  db: DataSource,
  sessionHash: string,
  value: number,
) {
  if (!Number.isInteger(value) || value < 0 || value > 2147483647)
    throw new Error("Invalid allowance");
  return db.transaction(async (m) => {
    const { actor } = await identity(m, { kind: "super_admin", sessionHash });
    const [setting] = await m.query(
      "SELECT integer_value FROM product_settings WHERE key='platform_subdomain_allowance' FOR UPDATE",
    );
    if (!setting) throw new Error("Missing product setting");
    if (setting.integer_value === value) return;
    await m.query(
      "UPDATE product_settings SET integer_value=$1 WHERE key='platform_subdomain_allowance'",
      [value],
    );
    await m.query(
      "INSERT INTO product_setting_history(setting_key,previous_value,new_value,actor_account_id,source) VALUES ('platform_subdomain_allowance',$1,$2,$3,'super_admin')",
      [setting.integer_value, value, actor],
    );
    await m.query(
      "SELECT pg_notify('product_settings_changed','platform_subdomain_allowance')",
    );
  });
}
