import { randomUUID } from "node:crypto";
import { In, IsNull, Not, type EntityManager } from "typeorm";
import { reservationMs } from "./postgres-site-address.js";
import { trashRetentionMs } from "./postgres-site-trash.js";
import {
  hostnameClaims,
  siteAddressChanges,
  sites,
  type SiteRow,
} from "./site-schema.js";

type ScopedSite = SiteRow & { label: string };

const isActive = ({ state }: Pick<SiteRow, "state">) =>
  state === "online" || state === "offline";

export async function readScopedRestoreSite(
  manager: EntityManager,
  accountId: string,
  siteId: string,
): Promise<ScopedSite | null> {
  const site = await manager
    .getRepository(sites)
    .findOneBy({ id: siteId, accountId });
  if (!site) return null;
  const address = await manager
    .getRepository(hostnameClaims)
    .findOneBy({ siteId });
  if (!address) throw new Error("The selected site has no address.");
  return { ...site, label: address.label };
}

const isPurging = ({ state }: Pick<SiteRow, "state">) => state === "purging";

/**
 * Replaces the archived sites of one account and removes the listed ones.
 * Returns the change in used site slots. The caller holds the account capacity
 * and owner locks in this transaction.
 */
export async function replaceScopedRestoreSites(
  manager: EntityManager,
  accountId: string,
  archived: readonly ScopedSite[],
  removed: readonly string[],
  now: Date,
): Promise<number> {
  const scope = new Set([...archived.map(({ id }) => id), ...removed]);
  if (!scope.size) return 0;
  const siteRows = manager.getRepository(sites);
  const claims = manager.getRepository(hostnameClaims);
  const changes = manager.getRepository(siteAddressChanges);
  const current = await siteRows.find({
    where: { id: In([...scope]) },
    order: { id: "ASC" },
    lock: { mode: "pessimistic_write" },
  });
  if (
    [...archived, ...current].some(
      (site) => site.accountId !== accountId || isPurging(site),
    )
  )
    throw new Error("The selected site cannot be replaced safely.");
  const names = archived.map(({ nameKey }) => nameKey);
  if (
    await siteRows.existsBy({
      accountId,
      nameKey: In(names),
      id: Not(In([...scope])),
    })
  )
    throw new Error("The archived site name is used by another site.");

  const addresses = await claims.find({
    where: [
      { siteId: In([...scope]) },
      { label: In(archived.map(({ label }) => label)) },
    ],
    order: { label: "ASC" },
    lock: { mode: "pessimistic_write" },
  });
  const byLabel = new Map(addresses.map((claim) => [claim.label, claim]));
  for (const { label } of archived) {
    const claim = byLabel.get(label);
    if (!claim) continue;
    const { siteId, formerSiteId, expiresAt, reserved } = claim;
    if (
      siteId
        ? !scope.has(siteId)
        : reserved ||
          (expiresAt &&
            expiresAt > now &&
            !(formerSiteId && scope.has(formerSiteId)))
    )
      throw new Error("The archived site address is not available.");
  }

  const targets = new Map(archived.map((site) => [site.id, site]));
  const held = new Map<string, string>();
  for (const { label, siteId } of addresses) {
    if (!siteId) continue;
    held.set(siteId, label);
    if (targets.get(siteId)?.label === label) continue;
    await claims.update(
      { label, siteId },
      {
        siteId: null,
        formerSiteId: siteId,
        expiresAt: new Date(now.getTime() + reservationMs),
      },
    );
  }
  if (removed.length) {
    await changes.delete({ siteId: In([...removed]) });
    await siteRows.delete({ id: In([...removed]) });
  }
  // Two sites may exchange names, so a wanted name leaves its unique key first.
  for (const { id, nameKey } of current) {
    const target = targets.get(id);
    if (target && target.nameKey !== nameKey && names.includes(nameKey))
      await siteRows.update(id, { nameKey: `restore:${id}` });
  }

  const existing = new Map(current.map((site) => [site.id, site]));
  for (const { label, ...restored } of archived) {
    const { id: siteId } = restored;
    const before = existing.get(siteId);
    const lifecycle = {
      state: restored.state,
      // An archived deadline may have passed and would purge the site at once.
      trashExpiresAt:
        restored.state === "trash"
          ? new Date(now.getTime() + trashRetentionMs)
          : null,
    };
    if (before) {
      // Suspension and deletion fields stay as they are now.
      await siteRows.update(siteId, {
        name: restored.name,
        nameKey: restored.nameKey,
        description: restored.description,
        ...lifecycle,
        liveIndexing: restored.liveIndexing,
        linkGeneration:
          Math.max(before.linkGeneration, restored.linkGeneration) + 1,
      });
    } else {
      await siteRows.insert({
        ...restored,
        ...lifecycle,
        linkGeneration: restored.linkGeneration + 1,
      });
    }
    const previous = held.get(siteId);
    if (previous === label) continue;
    if (byLabel.has(label))
      await claims.update(
        { label, siteId: IsNull() },
        { siteId, formerSiteId: null, expiresAt: null },
      );
    else await claims.insert({ label, siteId });
    if (previous)
      // A reversion does not use the owner's address change allowance.
      await changes.insert({
        id: randomUUID(),
        siteId,
        fromLabel: previous,
        toLabel: label,
        changedAt: now,
        reversion: true,
      });
  }
  return archived.filter(isActive).length - current.filter(isActive).length;
}
