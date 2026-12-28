import { randomUUID } from "node:crypto";
import { IsNull, Not, type EntityManager } from "typeorm";
import { reservationMs } from "./postgres-site-address.js";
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

// The caller holds the account capacity and owner locks in this transaction.
export async function replaceScopedRestoreSite(
  manager: EntityManager,
  archived: ScopedSite,
  now: Date,
): Promise<"inserted" | "replaced"> {
  const { label, ...restored } = archived;
  const { id: siteId, accountId, nameKey } = restored;
  const siteRows = manager.getRepository(sites);
  const claims = manager.getRepository(hostnameClaims);
  const current = await siteRows.findOne({
    where: { id: siteId },
    lock: { mode: "pessimistic_write" },
  });
  if (
    !isActive(restored) ||
    (current && (current.accountId !== accountId || !isActive(current)))
  )
    throw new Error("The selected site cannot be replaced safely.");
  if (await siteRows.existsBy({ accountId, nameKey, id: Not(siteId) }))
    throw new Error("The archived site name is used by another site.");

  const held = current
    ? await claims.findOne({
        where: { siteId },
        lock: { mode: "pessimistic_write" },
      })
    : null;
  const moves = held?.label !== label;
  const claim = moves
    ? await claims.findOne({
        where: { label },
        lock: { mode: "pessimistic_write" },
      })
    : null;
  if (
    claim &&
    (claim.siteId ||
      claim.reserved ||
      (claim.formerSiteId !== siteId &&
        claim.expiresAt &&
        claim.expiresAt > now))
  )
    throw new Error("The archived site address is not available.");

  if (current) {
    // Suspension and deletion fields stay as they are now.
    await siteRows.update(siteId, {
      name: restored.name,
      nameKey,
      description: restored.description,
      state: restored.state,
      liveIndexing: restored.liveIndexing,
      linkGeneration:
        Math.max(current.linkGeneration, restored.linkGeneration) + 1,
    });
  } else {
    await siteRows.insert({
      ...restored,
      linkGeneration: restored.linkGeneration + 1,
    });
  }
  if (moves) {
    if (held)
      await claims.update(
        { label: held.label, siteId },
        {
          siteId: null,
          formerSiteId: siteId,
          expiresAt: new Date(now.getTime() + reservationMs),
        },
      );
    if (claim)
      await claims.update(
        { label, siteId: IsNull() },
        { siteId, formerSiteId: null, expiresAt: null },
      );
    else await claims.insert({ label, siteId });
    if (held)
      // A reversion does not use the owner's address change allowance.
      await manager.getRepository(siteAddressChanges).insert({
        id: randomUUID(),
        siteId,
        fromLabel: held.label,
        toLabel: label,
        changedAt: now,
        reversion: true,
      });
  }
  return current ? "replaced" : "inserted";
}
