import { randomBytes } from "crypto";
import { DataSource, EntityManager } from "typeorm";
import { pilotPreviewLabel } from "./static-profile";

export type AllocationAuth =
  | { kind: "dashboard"; sessionHash: string }
  | { kind: "mcp"; credentialId: string; tokenHash: string };
export type SubdomainErrorCode =
  | "invalid"
  | "reserved"
  | "unavailable"
  | "quota"
  | "forbidden"
  | "site_not_found";
export class SubdomainError extends Error {
  constructor(public readonly code: SubdomainErrorCode) {
    super(code);
  }
}
const labelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
function hostnameFor(label: string): string {
  const base = process.env.PLATFORM_BASE_DOMAIN?.toLowerCase();
  if (
    !base ||
    base.length > 253 ||
    base.split(".").length < 2 ||
    !base.split(".").every((x) => labelPattern.test(x))
  )
    throw new Error("Invalid PLATFORM_BASE_DOMAIN");
  if (typeof label !== "string" || !labelPattern.test(label.toLowerCase()))
    throw new SubdomainError("invalid");
  const normalized = label.toLowerCase();
  const reserved = new Set([
    "www",
    "admin",
    "api",
    "mcp",
    ...(process.env.PLATFORM_RESERVED_LABELS || "")
      .toLowerCase()
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  ]);
  if (reserved.has(normalized) || pilotPreviewLabel.test(normalized))
    throw new SubdomainError("reserved");
  const hostname = `${normalized}.${base}`;
  if (hostname.length > 253) throw new SubdomainError("invalid");
  if (process.env.SERVICE_HOST?.toLowerCase() === hostname)
    throw new SubdomainError("reserved");
  return hostname;
}
export async function authorize(
  manager: EntityManager,
  auth: AllocationAuth,
): Promise<string> {
  let accountId: string | undefined;
  if (auth.kind === "dashboard") {
    const [session] = await manager.query(
      "SELECT account_id FROM sessions WHERE token_hash=$1 AND expires_at>now()",
      [auth.sessionHash],
    );
    accountId = session?.account_id;
  } else {
    const [credential] = await manager.query(
      "SELECT account_id FROM mcp_credentials WHERE id::text=$1",
      [auth.credentialId],
    );
    accountId = credential?.account_id;
  }
  if (!accountId) throw new SubdomainError("forbidden");
  const [account] = await manager.query(
    "SELECT id FROM accounts WHERE id=$1 AND status='Active' AND verified_at IS NOT NULL FOR UPDATE",
    [accountId],
  );
  if (!account) throw new SubdomainError("forbidden");
  if (auth.kind === "dashboard") {
    const [session] = await manager.query(
      "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
      [auth.sessionHash, accountId],
    );
    if (!session) throw new SubdomainError("forbidden");
  } else {
    const [credential] = await manager.query(
      "SELECT id FROM mcp_credentials WHERE id::text=$1 AND account_id=$2 AND token_hash=$3 AND state='Active' FOR UPDATE",
      [auth.credentialId, accountId, auth.tokenHash],
    );
    if (!credential) throw new SubdomainError("forbidden");
  }
  return accountId;
}
export async function allocateSubdomain(
  db: DataSource,
  auth: AllocationAuth,
  label: string,
  siteId?: string,
): Promise<{ id: string; hostname: string; siteId: string }> {
  const hostname = hostnameFor(label);
  try {
    return await db.transaction(async (manager) => {
      const accountId = await authorize(manager, auth);
      const [setting] = await manager.query(
        "SELECT integer_value FROM product_settings WHERE key='platform_subdomain_allowance' FOR SHARE",
      );
      if (!setting) throw new Error("Platform allowance missing");
      const [count] = await manager.query(
        "SELECT count(*)::int AS total FROM domains WHERE account_id=$1 AND source='platform' AND state IN ('Active','Inactive')",
        [accountId],
      );
      if (count.total >= setting.integer_value)
        throw new SubdomainError("quota");
      let site: { id: string };
      if (siteId !== undefined) {
        const [owned] = await manager.query(
          "SELECT id FROM sites WHERE id::text=$1 AND account_id=$2",
          [siteId, accountId],
        );
        if (!owned) throw new SubdomainError("site_not_found");
        site = owned;
      } else {
        [site] = await manager.query(
          "INSERT INTO sites(account_id,name) VALUES ($1,$2) RETURNING id",
          [accountId, hostname],
        );
      }
      const [domain] = await manager.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,$3,'platform','Active') RETURNING id",
        [accountId, site.id, hostname],
      );
      await manager.query(
        "INSERT INTO domain_history(domain_id,previous_state,new_state,actor,source) VALUES ($1,NULL,'Active','customer',$2)",
        [domain.id, auth.kind === "mcp" ? "mcp" : "dashboard"],
      );
      return { id: domain.id, hostname, siteId: site.id };
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    )
      throw new SubdomainError("unavailable");
    throw error;
  }
}
export async function checkSubdomainAvailability(
  db: DataSource,
  auth: AllocationAuth,
  label: string,
): Promise<{ hostname: string; available: boolean }> {
  const hostname = hostnameFor(label);
  return db.transaction(async (manager) => {
    await authorize(manager, auth);
    const [row] = await manager.query(
      "SELECT EXISTS(SELECT 1 FROM domains WHERE hostname=$1) AS taken",
      [hostname],
    );
    return { hostname, available: !row.taken };
  });
}
export async function suggestSubdomain(
  db: DataSource,
  auth: AllocationAuth,
): Promise<{ label: string; hostname: string }> {
  for (let i = 0; i < 10; i++) {
    const label = `site-${randomBytes(6).toString("hex")}`;
    const result = await checkSubdomainAvailability(db, auth, label);
    if (result.available) return { label, hostname: result.hostname };
  }
  throw new SubdomainError("unavailable");
}
