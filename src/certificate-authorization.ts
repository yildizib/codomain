import { EntityManager } from "typeorm";
import { entitled } from "./custom-domains";
import { AllocationAuth, SubdomainError } from "./subdomains";

/** Called inside a transaction; locks account, site and domain in publication order. */
export async function lockCertificateDomain(
  manager: EntityManager,
  auth: AllocationAuth,
  domainId: string,
): Promise<{ id: string; hostname: string; siteId: string }> {
  if (auth.kind !== "dashboard" || !/^[1-9][0-9]{0,18}$/.test(domainId))
    throw new SubdomainError("forbidden");
  const account = await entitled(manager, auth);
  const [snapshot] = await manager.query(
    "SELECT site_id FROM domains WHERE id::text=$1 AND account_id=$2",
    [domainId, account],
  );
  if (!snapshot) throw new SubdomainError("forbidden");
  const [site] = await manager.query(
    "SELECT id FROM sites WHERE id=$1 AND account_id=$2 FOR UPDATE",
    [snapshot.site_id, account],
  );
  if (!site) throw new SubdomainError("forbidden");
  const [domain] = await manager.query(
    `SELECT id, hostname, site_id, verified_at, purchase_id FROM domains WHERE id::text=$1 AND account_id=$2 AND site_id=$3 AND source IN ('custom_domain','custom_subdomain') AND state IN ('Pending','Active','Inactive') FOR UPDATE`,
    [domainId, account, site.id],
  );
  if (!domain || !domain.verified_at) throw new SubdomainError("forbidden");
  if (domain.purchase_id) {
    const [purchase] = await manager.query(
      "SELECT id FROM domain_purchases WHERE id=$1 AND account_id=$2 AND domain_id=$3 AND state='Registered' AND routing_state='Ready'",
      [domain.purchase_id, account, domain.id],
    );
    if (!purchase) throw new SubdomainError("forbidden");
  }
  return {
    id: String(domain.id),
    hostname: domain.hostname,
    siteId: String(site.id),
  };
}
