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

export async function readSiteAddressChangeLimit(
  manager: EntityManager,
  accountId: string,
) {
  const settings = await manager.getRepository(siteAddressLimits).findBy({
    scope: In([globalSetting, accountId]),
  });
  return (
    settings.find(({ scope }) => scope === accountId)?.limit ??
    settings.find(({ scope }) => scope === globalSetting)?.limit ??
    defaultAddressChanges
  );
}
