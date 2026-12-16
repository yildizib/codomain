import { EntitySchema, type EntityManager } from "typeorm";

export interface SiteCapacityRow {
  accountId: string;
  allocated: number;
  override: number | null;
}

export interface SiteLimitRow {
  id: number;
  defaultLimit: number;
}

export const siteCapacity = new EntitySchema<SiteCapacityRow>({
  name: "SiteCapacity",
  tableName: "usage_site_capacity",
  columns: {
    accountId: { name: "account_id", type: "uuid", primary: true },
    allocated: { type: "integer", default: 0 },
    override: { name: "limit_override", type: "integer", nullable: true },
  },
});

export const siteLimit = new EntitySchema<SiteLimitRow>({
  name: "SiteLimit",
  tableName: "usage_site_limit",
  columns: {
    id: { type: "integer", primary: true },
    defaultLimit: { name: "default_limit", type: "integer" },
  },
});

export async function lockAccountCapacity(
  manager: EntityManager,
  accountId: string,
) {
  const capacity = manager.getRepository(siteCapacity);
  await capacity.upsert({ accountId }, { conflictPaths: ["accountId"] });
  return capacity.findOneOrFail({
    where: { accountId },
    lock: { mode: "pessimistic_write" },
  });
}

export function lockExistingAccountCapacity(
  manager: EntityManager,
  accountId: string,
) {
  return manager.getRepository(siteCapacity).findOne({
    where: { accountId },
    lock: { mode: "pessimistic_write" },
  });
}

export async function lockSiteCapacity(
  manager: EntityManager,
  accountId: string,
) {
  const capacity = manager.getRepository(siteCapacity);
  const current = await lockAccountCapacity(manager, accountId);
  const effective =
    current.override ??
    (await manager.getRepository(siteLimit).findOneByOrFail({ id: 1 }))
      .defaultLimit;
  return {
    limit: effective,
    inUse: current.allocated,
    async allocate() {
      const result = await capacity.increment({ accountId }, "allocated", 1);
      if (result.affected !== 1)
        throw new Error("Unable to reserve the site slot.");
    },
    async release() {
      if (current.allocated <= 0) throw new Error("No site slot to release.");
      const result = await capacity.decrement({ accountId }, "allocated", 1);
      if (result.affected !== 1)
        throw new Error("Unable to release the site slot.");
    },
  };
}

export async function saveSiteCapacityLimit(
  manager: EntityManager,
  accountId: string | null,
  value: number | null,
) {
  if (accountId) {
    await manager
      .getRepository(siteCapacity)
      .upsert({ accountId, override: value }, ["accountId"]);
  } else {
    await manager
      .getRepository(siteLimit)
      .update(1, { defaultLimit: value ?? 5 });
  }
}
