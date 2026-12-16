import { In, IsNull, LessThanOrEqual, type EntityManager } from "typeorm";
import type { SiteOwner } from "../application/allocate-site.js";
import {
  hostnameClaims,
  isSiteSuspended,
  siteAddressChanges,
  sites,
} from "./site-schema.js";

interface SitePurgePorts {
  lockEligibleOwner(
    manager: EntityManager,
    accountId: string,
  ): Promise<boolean>;
  recordPending(
    manager: EntityManager,
    entry: { siteId: string; requestedAt: Date },
  ): Promise<void>;
}

export class PostgresSitePurge {
  constructor(
    private readonly database: EntityManager,
    private readonly ports: SitePurgePorts,
  ) {}

  async confirm(owner: SiteOwner, siteId: string, label: string) {
    if (owner.channel !== "panel") return { status: "not-found" } as const;
    return this.database.transaction(async (manager) => {
      if (!(await this.ports.lockEligibleOwner(manager, owner.accountId)))
        return { status: "owner-ineligible" } as const;
      const site = await manager.getRepository(sites).findOne({
        where: { id: siteId, accountId: owner.accountId },
        lock: { mode: "pessimistic_write" },
      });
      if (
        !site ||
        isSiteSuspended(site) ||
        (site.state !== "trash" && site.state !== "purging")
      )
        return { status: "not-found" } as const;
      const address = await manager
        .getRepository(hostnameClaims)
        .findOneByOrFail({ siteId });
      if (address.label !== label)
        return { status: "confirmation-mismatch" } as const;
      if (site.state === "trash") await this.begin(manager, siteId, new Date());
      return { status: "deletion-pending" } as const;
    });
  }

  async expire(now: Date) {
    const expired = {
      state: "trash" as const,
      trashExpiresAt: LessThanOrEqual(now),
      administratorDeletionDueAt: IsNull(),
    };
    const candidates = await this.database.getRepository(sites).find({
      where: expired,
      order: { trashExpiresAt: "ASC", id: "ASC" },
      take: 20,
    });
    for (const { id, accountId } of candidates) {
      await this.database.transaction(async (manager) => {
        if (!(await this.ports.lockEligibleOwner(manager, accountId))) return;
        const site = await manager.getRepository(sites).findOne({
          where: { id, ...expired },
          lock: { mode: "pessimistic_write" },
        });
        if (site) await this.begin(manager, id, now);
      });
    }
  }
  async expireAdministratorDeletions(
    now: Date,
    lockScope: (
      manager: EntityManager,
      accountId: string,
    ) => Promise<(() => Promise<void>) | undefined>,
  ) {
    const expired = {
      state: In(["online", "offline", "trash"]),
      administratorDeletionDueAt: LessThanOrEqual(now),
    };
    const candidates = await this.database.getRepository(sites).find({
      where: expired,
      select: { id: true, accountId: true },
      order: { administratorDeletionDueAt: "ASC", id: "ASC" },
      take: 20,
    });
    for (const { id, accountId } of candidates) {
      await this.database.transaction(async (manager) => {
        const release = await lockScope(manager, accountId);
        if (!release) return;
        const site = await manager.getRepository(sites).findOne({
          where: { id, accountId, ...expired },
          lock: { mode: "pessimistic_write" },
        });
        if (!site) return;
        if (site.state !== "trash") await release();
        await this.begin(manager, id, now);
      });
    }
  }

  private async begin(
    manager: EntityManager,
    siteId: string,
    requestedAt: Date,
  ) {
    await manager.getRepository(sites).update(siteId, { state: "purging" });
    await this.ports.recordPending(manager, { siteId, requestedAt });
  }
}

export async function finalizeSiteDeletion(
  manager: EntityManager,
  siteId: string,
  deleteContent: (manager: EntityManager, siteId: string) => Promise<void>,
  markProtected: (manager: EntityManager, siteId: string) => Promise<void>,
) {
  await manager.transaction(async (transaction) => {
    const repository = transaction.getRepository(sites);
    const site = await repository.findOne({
      where: { id: siteId, state: "purging" },
      lock: { mode: "pessimistic_write" },
    });
    if (!site) return;
    await deleteContent(transaction, siteId);
    await deleteSiteRows(transaction, siteId);
    await markProtected(transaction, siteId);
  });
}

export async function removeRestoredSite(
  manager: EntityManager,
  siteId: string,
  cleanup: (accountId: string, allocated: boolean) => Promise<void>,
) {
  const site = await manager.getRepository(sites).findOne({
    where: { id: siteId },
    lock: { mode: "pessimistic_write" },
  });
  if (!site) return;
  await cleanup(
    site.accountId,
    site.state === "online" || site.state === "offline",
  );
  await deleteSiteRows(manager, siteId);
}

async function deleteSiteRows(manager: EntityManager, siteId: string) {
  await manager.getRepository(siteAddressChanges).delete({ siteId });
  const claims = manager.getRepository(hostnameClaims);
  await claims.update({ siteId, reserved: true }, { siteId: null });
  await claims.update(
    { formerSiteId: siteId, reserved: true },
    { formerSiteId: null, expiresAt: null },
  );
  await claims.delete([{ siteId }, { formerSiteId: siteId }]);
  await manager.getRepository(sites).delete({ id: siteId });
}

export async function deleteOwnerSites(
  transaction: EntityManager,
  accountId: string,
  deleteContent: (transaction: EntityManager, siteId: string) => Promise<void>,
) {
  const owned = await transaction.getRepository(sites).find({
    where: { accountId },
    select: { id: true, state: true },
    order: { id: "ASC" },
    lock: { mode: "pessimistic_write" },
  });
  if (owned.some(({ state }) => state === "purging"))
    throw new Error(
      "An existing site purge must finish before account deletion.",
    );
  for (const { id } of owned) {
    await deleteContent(transaction, id);
    await deleteSiteRows(transaction, id);
  }
  return owned.map(({ id }) => id);
}
