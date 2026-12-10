import { randomBytes } from "crypto";
import { Resolver } from "dns/promises";
import { isIP } from "net";
import { DataSource, EntityManager } from "typeorm";
import { AllocationAuth, authorize, SubdomainError } from "./subdomains";

type Source = "custom_domain" | "custom_subdomain";
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export function normalizeCustomHostname(input: string): string {
  if (typeof input !== "string") throw new SubdomainError("invalid");
  const host = input.toLowerCase().replace(/\.$/, "");
  if (
    host.length > 230 ||
    host.split(".").length < 2 ||
    isIP(host) ||
    !host.split(".").every((x) => label.test(x))
  )
    throw new SubdomainError("invalid");
  const protectedNames = [
    process.env.PLATFORM_BASE_DOMAIN,
    process.env.SERVICE_HOST,
    process.env.PREVIEW_BASE_DOMAIN,
  ]
    .filter((x): x is string => !!x)
    .map((x) => x.toLowerCase().replace(/\.$/, ""));
  if (protectedNames.some((name) => host === name || host.endsWith(`.${name}`)))
    throw new SubdomainError("reserved");
  return host;
}
export async function entitled(m: EntityManager, auth: AllocationAuth) {
  const account = await authorize(m, auth);
  const [row] = await m.query(
    "SELECT custom_domain_entitled FROM accounts WHERE id=$1",
    [account],
  );
  if (!row?.custom_domain_entitled) throw new SubdomainError("forbidden");
  return account;
}
function instructions(row: any) {
  const targets = (process.env.CUSTOM_DOMAIN_INGRESS_IPS || "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => isIP(x));
  const cname = process.env.CUSTOM_SUBDOMAIN_CNAME?.toLowerCase().replace(
    /\.$/,
    "",
  );
  const validCname =
    cname &&
    cname.length <= 253 &&
    cname.split(".").length >= 2 &&
    cname.split(".").every((x) => label.test(x));
  return {
    id: String(row.id),
    siteId: String(row.site_id),
    hostname: row.hostname,
    source: row.source,
    wildcardRouting: row.wildcard_routing,
    state: row.state,
    domainId: row.domain_id ? String(row.domain_id) : null,
    proof: {
      name: `_codomain-verification.${row.hostname}`,
      type: "TXT",
      value: row.challenge,
    },
    routing:
      row.source === "custom_domain"
        ? targets.length
          ? targets.map((value) => ({
              type: isIP(value) === 4 ? "A" : "AAAA",
              value,
            }))
          : null
        : validCname
          ? [{ type: "CNAME", value: cname }]
          : null,
  };
}
export async function createCustomDomainRequest(
  db: DataSource,
  auth: AllocationAuth,
  input: {
    siteId: string;
    hostname: string;
    source: Source;
    wildcardRouting: boolean;
  },
) {
  const hostname = normalizeCustomHostname(input.hostname);
  if (
    !/^[1-9][0-9]{0,18}$/.test(input.siteId) ||
    !["custom_domain", "custom_subdomain"].includes(input.source) ||
    typeof input.wildcardRouting !== "boolean"
  )
    throw new SubdomainError("invalid");
  return db.transaction(async (m) => {
    const account = await entitled(m, auth);
    const [site] = await m.query(
      "SELECT id FROM sites WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
      [input.siteId, account],
    );
    if (!site) throw new SubdomainError("site_not_found");
    const [existing] = await m.query(
      "SELECT * FROM custom_domain_requests WHERE account_id=$1 AND hostname=$2 FOR UPDATE",
      [account, hostname],
    );
    if (existing) {
      if (
        String(existing.site_id) !== input.siteId ||
        existing.source !== input.source ||
        existing.wildcard_routing !== input.wildcardRouting
      )
        throw new SubdomainError("invalid");
      return instructions(existing);
    }
    const [row] = await m.query(
      "INSERT INTO custom_domain_requests(account_id,site_id,hostname,source,wildcard_routing,challenge) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *",
      [
        account,
        input.siteId,
        hostname,
        input.source,
        input.wildcardRouting,
        `codomain=${randomBytes(32).toString("hex")}`,
      ],
    );
    await m.query(
      "INSERT INTO custom_domain_request_history(request_id,new_state,source) VALUES ($1,'Pending',$2)",
      [row.id, auth.kind],
    );
    return instructions(row);
  });
}
export async function lockHostname(m: EntityManager, hostname: string) {
  await m.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 15014))", [
    hostname,
  ]);
}
async function resolveProof(name: string): Promise<string[][]> {
  const servers = (process.env.CUSTOM_DOMAIN_DNS_SERVERS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!servers.length || servers.length > 3 || servers.some((s) => !isIP(s)))
    throw new Error("DNS resolver unavailable");
  const resolver = new Resolver({ timeout: 2000, tries: 1 });
  resolver.setServers(servers);
  return resolver.resolveTxt(name);
}
export async function verifyCustomDomainRequest(
  db: DataSource,
  auth: AllocationAuth,
  requestId: string,
  lookup: (name: string) => Promise<string[][]> = resolveProof,
) {
  if (!/^[1-9][0-9]{0,18}$/.test(requestId))
    throw new SubdomainError("invalid");
  const snapshot = await db.transaction(async (m) => {
    const account = await entitled(m, auth);
    const [row] = await m.query(
      "SELECT * FROM custom_domain_requests WHERE id::text=$1 AND account_id=$2",
      [requestId, account],
    );
    if (!row) throw new SubdomainError("forbidden");
    return row;
  });
  if (snapshot.state === "Verified") return instructions(snapshot);
  let answers: string[][];
  try {
    answers = await lookup(`_codomain-verification.${snapshot.hostname}`);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error.code === "ENODATA" || error.code === "ENOTFOUND")
    )
      return {
        ...instructions(snapshot),
        verification: "missing_or_incorrect",
      };
    return { ...instructions(snapshot), verification: "unavailable" };
  }
  if (!answers.some((parts) => parts.join("") === snapshot.challenge))
    return { ...instructions(snapshot), verification: "missing_or_incorrect" };
  try {
    return await db.transaction(async (m) => {
      const account = await entitled(m, auth);
      const [site] = await m.query(
        "SELECT id FROM sites WHERE id=$1 AND account_id=$2 FOR UPDATE",
        [snapshot.site_id, account],
      );
      if (!site) throw new SubdomainError("forbidden");
      const [row] = await m.query(
        "SELECT * FROM custom_domain_requests WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
        [requestId, account],
      );
      if (
        !row ||
        String(row.site_id) !== String(snapshot.site_id) ||
        row.hostname !== snapshot.hostname ||
        row.challenge !== snapshot.challenge ||
        row.source !== snapshot.source ||
        row.wildcard_routing !== snapshot.wildcard_routing
      )
        throw new SubdomainError("forbidden");
      if (row.state === "Verified") return instructions(row);
      await lockHostname(m, row.hostname);
      const [reserved] = await m.query(
        "SELECT 1 FROM purchase_reservations WHERE hostname=$1",
        [row.hostname],
      );
      if (reserved) throw new SubdomainError("unavailable");
      const [domain] = await m.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state,wildcard_routing,verified_at) VALUES ($1,$2,$3,$4,'Pending',$5,now()) RETURNING id",
        [account, row.site_id, row.hostname, row.source, row.wildcard_routing],
      );
      await m.query(
        "INSERT INTO domain_history(domain_id,previous_state,new_state,actor,source) VALUES ($1,NULL,'Pending',$2,$3)",
        [domain.id, account, auth.kind],
      );
      await m.query(
        "UPDATE custom_domain_requests SET state='Verified',domain_id=$2 WHERE id=$1",
        [row.id, domain.id],
      );
      await m.query(
        "INSERT INTO custom_domain_request_history(request_id,new_state,source) VALUES ($1,'Verified',$2)",
        [row.id, auth.kind],
      );
      return instructions({ ...row, state: "Verified", domain_id: domain.id });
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
