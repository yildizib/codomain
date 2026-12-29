import { In, type EntityManager } from "typeorm";
import type { SiteOwner } from "../application/allocate-site.js";
import { siteName } from "../domain/site-address.js";
import { hostnameClaims, isSiteSuspended, sites } from "./site-schema.js";

export const trashRetentionMs = 7 * 24 * 60 * 60 * 1000;

export async function readAnnouncementSiteCounts(
  manager: EntityManager,
  accountId: string,
  now: Date,
) {
  const owned = await manager.getRepository(sites).find({
    where: { accountId, state: In(["online", "offline"]) },
    select: {
      id: true,
      state: true,
      suspendedAt: true,
      suspensionEndsAt: true,
      suspensionCleanupPending: true,
      administratorDeletionDueAt: true,
    },
  });
  return {
    siteIds: owned.map(({ id }) => id),
    active: owned.filter(
      (site) => site.state === "online" && !isSiteSuspended(site, now),
    ).length,
  };
}

export async function listOwnedSites(
  manager: EntityManager,
  accountId: string,
  discovery?: { name?: string },
) {
  const name =
    discovery?.name === undefined ? undefined : siteName(discovery.name);
  if (discovery?.name !== undefined && !name) return [];
  const filters = { accountId, ...(name ? { nameKey: name.ownerKey } : {}) };
  const owned = await manager.getRepository(sites).find({
    where: discovery
      ? [
          { ...filters, state: "online" },
          { ...filters, state: "offline" },
        ]
      : filters,
    order: { createdAt: "DESC", id: "ASC" },
  });
  if (owned.length === 0) return [];
  const addresses = await manager.getRepository(hostnameClaims).findBy({
    siteId: In(owned.map(({ id }) => id)),
  });
  const labels = new Map(addresses.map(({ siteId, label }) => [siteId, label]));
  return owned.flatMap(({ id, name, state, trashExpiresAt }) => {
    const label = labels.get(id);
    return label ? [{ id, name, state, label, trashExpiresAt }] : [];
  });
}

interface SiteTrashPorts {
  lockCapacity(
    manager: EntityManager,
    accountId: string,
  ): Promise<{
    limit: number;
    inUse: number;
    allocate(): Promise<void>;
    release(): Promise<void>;
  }>;
  lockEligibleOwner(
    manager: EntityManager,
    accountId: string,
  ): Promise<boolean>;
  discardDraftLease(manager: EntityManager, siteId: string): Promise<void>;
  revokeDraftLink?(manager: EntityManager, siteId: string): Promise<boolean>;
  clearLiveSelection?(manager: EntityManager, siteId: string): Promise<void>;
  recordActivity(
    manager: EntityManager,
    owner: SiteOwner,
    siteId: string,
    at: Date,
    action: "site.trashed" | "site.restored",
  ): Promise<void>;
}

export class PostgresSiteTrash {
  constructor(
    private readonly database: EntityManager,
    private readonly ports: SiteTrashPorts,
  ) {}

  async change(owner: SiteOwner, siteId: string, action: "trash" | "restore") {
    if (action === "restore" && owner.channel !== "panel")
      return { status: "not-found" } as const;

    return this.database.transaction(async (manager) => {
      const capacity = await this.ports.lockCapacity(manager, owner.accountId);
      if (!(await this.ports.lockEligibleOwner(manager, owner.accountId))) {
        return { status: "owner-ineligible" } as const;
      }
      const siteRows = manager.getRepository(sites);
      const site = await siteRows.findOne({
        where: { id: siteId, accountId: owner.accountId },
        lock: { mode: "pessimistic_write" },
      });
      if (!site || site.state === "purging" || isSiteSuspended(site))
        return { status: "not-found" } as const;
      const at = new Date();
      if (action === "trash") {
        if (site.trashExpiresAt)
          return { status: "trashed", expiresAt: site.trashExpiresAt } as const;
        const expiresAt = new Date(at.getTime() + trashRetentionMs);
        await siteRows.update(siteId, {
          state: "trash",
          trashExpiresAt: expiresAt,
          linkGeneration: site.linkGeneration + 1,
        });
        await capacity.release();
        await this.ports.discardDraftLease(manager, siteId);
        await this.ports.revokeDraftLink?.(manager, siteId);
        await this.ports.clearLiveSelection?.(manager, siteId);
        await this.ports.recordActivity(
          manager,
          owner,
          siteId,
          at,
          "site.trashed",
        );
        return { status: "trashed", expiresAt } as const;
      }
      if (!site.trashExpiresAt || site.trashExpiresAt <= at)
        return { status: "not-restorable" } as const;
      if (capacity.inUse >= capacity.limit)
        return {
          status: "capacity",
          limit: capacity.limit,
          inUse: capacity.inUse,
        } as const;

      const address = await manager
        .getRepository(hostnameClaims)
        .findOneByOrFail({ siteId });
      await siteRows.update(siteId, { state: "offline", trashExpiresAt: null });
      await capacity.allocate();
      await this.ports.recordActivity(
        manager,
        owner,
        siteId,
        at,
        "site.restored",
      );
      return { status: "restored", label: address.label } as const;
    });
  }
}
