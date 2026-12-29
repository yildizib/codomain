import { EntitySchema, In, type EntityManager } from "typeorm";

const globalSetting = "default";
const defaultAddressChanges = 3;

export interface SiteAddressLimitRow {
  scope: string;
  limit: number;
}

export const siteAddressLimits = new EntitySchema<SiteAddressLimitRow>({
  name: "SiteAddressLimit",
  tableName: "usage_site_address_limit",
  columns: {
    scope: { type: "varchar", primary: true, length: 36 },
    limit: { type: "integer" },
  },
});

export async function resolveSiteAddressChangeLimit(
  manager: EntityManager,
  accountId: string,
): Promise<{ value: number; source: "account" | "default" }> {
  const settings = await manager.getRepository(siteAddressLimits).findBy({
    scope: In([globalSetting, accountId]),
  });
  const account = settings.find(({ scope }) => scope === accountId)?.limit;
  return account !== undefined
    ? { value: account, source: "account" }
    : {
        value:
          settings.find(({ scope }) => scope === globalSetting)?.limit ??
          defaultAddressChanges,
        source: "default",
      };
}

export async function readSiteAddressChangeLimit(
  manager: EntityManager,
  accountId: string,
) {
  return (await resolveSiteAddressChangeLimit(manager, accountId)).value;
}

export async function saveSiteAddressChangeLimit(
  manager: EntityManager,
  accountId: string | null,
  value: number | null,
) {
  const scope = accountId ?? globalSetting;
  const repository = manager.getRepository(siteAddressLimits);
  if (value === null) await repository.delete({ scope });
  else await repository.upsert({ scope, limit: value }, ["scope"]);
}
