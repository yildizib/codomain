import { EntitySchema, In, type EntityManager } from "typeorm";

export interface SiteRow {
  id: string;
  accountId: string;
  name: string;
  nameKey: string;
  description: string | null;
  createdAt: Date;
  state: "offline" | "online" | "trash" | "purging";
  trashExpiresAt: Date | null;
  linkGeneration: number;
  liveIndexing: boolean;
}

export interface HostnameClaimRow {
  label: string;
  siteId: string | null;
  reserved: boolean;
  formerSiteId: string | null;
  expiresAt: Date | null;
}
export interface SiteAddressChangeRow {
  id: string;
  siteId: string;
  fromLabel: string;
  toLabel: string;
  changedAt: Date;
  reversion: boolean;
}

export const sites = new EntitySchema<SiteRow>({
  name: "Site",
  tableName: "sites_site",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    name: { type: "varchar", length: 100 },
    nameKey: { name: "name_key", type: "text" },
    description: { type: "varchar", length: 500, nullable: true },
    createdAt: { name: "created_at", type: "timestamptz" },
    state: { type: "varchar" },
    trashExpiresAt: {
      name: "trash_expires_at",
      type: "timestamptz",
      nullable: true,
    },
    linkGeneration: { name: "link_generation", type: "integer", default: 0 },
    liveIndexing: { name: "live_indexing", type: "boolean", default: true },
  },
  uniques: [{ name: "uq_sites_owner_name", columns: ["accountId", "nameKey"] }],
});

export async function lockOwnedActiveSite(
  manager: EntityManager,
  accountId: string,
  siteId: string,
  mode: "pessimistic_read" | "pessimistic_write" = "pessimistic_read",
): Promise<boolean> {
  const site = await manager.getRepository(sites).findOne({
    where: { id: siteId, accountId, state: In(["online", "offline"]) },
    select: { id: true },
    lock: { mode },
  });
  return site !== null;
}

export async function readSiteAccountId(
  manager: EntityManager,
  siteId: string,
) {
  return (await manager.getRepository(sites).findOneBy({ id: siteId }))
    ?.accountId;
}

export async function readActiveSiteAddress(
  manager: EntityManager,
  siteId: string,
) {
  const site = await manager.getRepository(sites).findOneBy({
    id: siteId,
    state: In(["online", "offline"]),
  });
  if (!site) return undefined;
  const address = await manager
    .getRepository(hostnameClaims)
    .findOneBy({ siteId });
  return address
    ? { accountId: site.accountId, label: address.label }
    : undefined;
}
export async function setOwnedSiteOnline(
  manager: EntityManager,
  accountId: string,
  siteId: string,
  online: boolean,
) {
  const result = await manager
    .getRepository(sites)
    .update(
      { id: siteId, accountId, state: In(["online", "offline"]) },
      { state: online ? "online" : "offline" },
    );
  if (result.affected !== 1)
    throw new Error("Owned site publication state is unavailable.");
}

export async function takeOwnedSitesOffline(
  manager: EntityManager,
  accountId: string,
) {
  const repository = manager.getRepository(sites);
  const active = await repository.find({
    where: { accountId, state: In(["online", "offline"]) },
    select: { id: true, linkGeneration: true },
    order: { id: "ASC" },
    lock: { mode: "pessimistic_write" },
  });
  for (const site of active) {
    await repository.update(site.id, {
      state: "offline",
      linkGeneration: site.linkGeneration + 1,
    });
  }
  return active.map(({ id }) => id);
}

export async function lockDraftLinkSite(
  manager: EntityManager,
  accountId: string,
  siteId: string,
  mode: "pessimistic_read" | "pessimistic_write" = "pessimistic_write",
) {
  const site = await manager.getRepository(sites).findOne({
    where: { id: siteId, accountId, state: In(["online", "offline"]) },
    select: { id: true, linkGeneration: true, state: true, liveIndexing: true },
    lock: { mode },
  });
  if (!site) return undefined;
  const address = await manager.getRepository(hostnameClaims).findOneByOrFail({
    siteId,
  });
  return {
    label: address.label,
    generation: site.linkGeneration,
    state: site.state,
    liveIndexing: site.liveIndexing,
  };
}
export async function setSiteLiveIndexing(
  manager: EntityManager,
  accountId: string,
  siteId: string,
  enabled: boolean,
) {
  const result = await manager
    .getRepository(sites)
    .update(
      { id: siteId, accountId, state: In(["online", "offline"]) },
      { liveIndexing: enabled },
    );
  if (result.affected !== 1)
    throw new Error("Owned site indexing state is unavailable.");
}

export async function readDraftDeliverySite(
  manager: EntityManager,
  label: string,
) {
  const address = await manager
    .getRepository(hostnameClaims)
    .findOneBy({ label });
  if (!address?.siteId) return undefined;
  const site = await manager.getRepository(sites).findOneBy({
    id: address.siteId,
    state: In(["online", "offline"]),
  });
  return site ?? undefined;
}

export const hostnameClaims = new EntitySchema<HostnameClaimRow>({
  name: "HostnameClaim",
  tableName: "sites_hostname_claim",
  columns: {
    label: {
      type: "varchar",
      length: 32,
      primary: true,
      primaryKeyConstraintName: "pk_sites_hostname_label",
    },
    siteId: { name: "site_id", type: "uuid", nullable: true },
    reserved: { type: "boolean", default: false },
    formerSiteId: { name: "former_site_id", type: "uuid", nullable: true },
    expiresAt: { name: "expires_at", type: "timestamptz", nullable: true },
  },
  uniques: [{ name: "uq_sites_current_hostname", columns: ["siteId"] }],
});

export const siteAddressChanges = new EntitySchema<SiteAddressChangeRow>({
  name: "SiteAddressChange",
  tableName: "sites_address_change",
  columns: {
    id: { type: "uuid", primary: true },
    siteId: { name: "site_id", type: "uuid" },
    fromLabel: { name: "from_label", type: "varchar", length: 32 },
    toLabel: { name: "to_label", type: "varchar", length: 32 },
    changedAt: { name: "changed_at", type: "timestamptz" },
    reversion: { type: "boolean" },
  },
  indices: [{ columns: ["siteId", "changedAt"] }],
});
