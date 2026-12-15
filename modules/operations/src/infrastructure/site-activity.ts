import { randomUUID } from "node:crypto";
import { EntitySchema, type EntityManager } from "typeorm";

export interface SiteActivityRow {
  id: string;
  accountId: string;
  siteId: string;
  channel: "panel" | "mcp";
  action:
    | "site.created"
    | "site.trashed"
    | "site.restored"
    | "site.indexing-enabled"
    | "site.indexing-disabled"
    | "draft.lease-force-released"
    | "upload.infected";
  occurredAt: Date;
}

export const siteActivity = new EntitySchema<SiteActivityRow>({
  name: "SiteActivity",
  tableName: "operations_site_activity",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    siteId: { name: "site_id", type: "uuid" },
    channel: { type: "varchar" },
    action: { type: "varchar" },
    occurredAt: { name: "occurred_at", type: "timestamptz" },
  },
  indices: [
    {
      name: "ix_operations_site_activity_owner_time",
      columns: ["accountId", "occurredAt"],
    },
  ],
});
export async function readSiteActivity(
  manager: EntityManager,
  accountId: string,
) {
  const rows = await manager.getRepository(siteActivity).find({
    where: { accountId },
    order: { occurredAt: "DESC", id: "DESC" },
    take: 100,
  });
  return rows.map(({ id, siteId, channel, action, occurredAt }) => ({
    id,
    siteId,
    channel,
    action,
    occurredAt: occurredAt.toISOString(),
  }));
}

export async function recordSiteCreation(
  manager: EntityManager,
  owner: { accountId: string; channel: "panel" | "mcp" },
  siteId: string,
  occurredAt: Date,
): Promise<void> {
  await recordSiteActivity(manager, owner, siteId, occurredAt, "site.created");
}

export async function recordSiteActivity(
  manager: EntityManager,
  owner: { accountId: string; channel: "panel" | "mcp" },
  siteId: string,
  occurredAt: Date,
  action: SiteActivityRow["action"],
): Promise<void> {
  await manager.getRepository(siteActivity).insert({
    id: randomUUID(),
    ...owner,
    siteId,
    action,
    occurredAt,
  });
}
