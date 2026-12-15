import { IsNull, LessThanOrEqual, type EntityManager } from "typeorm";
import { hostnameClaims } from "./site-schema.js";

export async function claimHostname(
  manager: EntityManager,
  label: string,
  siteId: string,
  now: Date,
): Promise<void> {
  const claims = manager.getRepository(hostnameClaims);
  const unclaimed = { label, siteId: IsNull(), reserved: false };
  const changed = await claims.update(
    [
      { ...unclaimed, expiresAt: IsNull() },
      { ...unclaimed, expiresAt: LessThanOrEqual(now) },
    ],
    { siteId, formerSiteId: null, expiresAt: null },
  );
  if (!changed.affected) await claims.insert({ label, siteId });
}
