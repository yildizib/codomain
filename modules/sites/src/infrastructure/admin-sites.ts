import { In, Not, type EntityManager } from "typeorm";
import { hostnameClaims, isSiteSuspended, sites } from "./site-schema.js";

export async function countAdminSites(
  manager: EntityManager,
  accountIds: readonly string[],
) {
  const counts = new Map<string, number>();
  if (accountIds.length === 0) return counts;
  const owned = await manager.getRepository(sites).find({
    where: { accountId: In([...accountIds]), state: In(["online", "offline"]) },
    select: { accountId: true },
  });
  for (const { accountId } of owned)
    counts.set(accountId, (counts.get(accountId) ?? 0) + 1);
  return counts;
}

export async function listAdminSites(
  manager: EntityManager,
  accountId: string,
  now: Date,
) {
  const owned = await manager.getRepository(sites).find({
    where: { accountId, state: Not("purging") },
    select: {
      id: true,
      name: true,
      state: true,
      suspendedAt: true,
      suspensionEndsAt: true,
      suspensionCleanupPending: true,
      administratorDeletionDueAt: true,
    },
    order: { createdAt: "DESC", id: "ASC" },
  });
  if (owned.length === 0) return [];
  const claims = await manager
    .getRepository(hostnameClaims)
    .findBy({ siteId: In(owned.map(({ id }) => id)) });
  const labels = new Map(claims.map(({ siteId, label }) => [siteId, label]));
  return owned.flatMap((site) => {
    const label = labels.get(site.id);
    return label && site.state !== "purging"
      ? [
          {
            id: site.id,
            name: site.name,
            state: site.state,
            label,
            suspended: isSiteSuspended(site, now),
          },
        ]
      : [];
  });
}
