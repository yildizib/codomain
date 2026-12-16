import { randomUUID } from "node:crypto";
import {
  And,
  EntitySchema,
  LessThanOrEqual,
  MoreThan,
  MoreThanOrEqual,
  type EntityManager,
} from "typeorm";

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
    | "site.published"
    | "site.unpublished"
    | "upload.committed"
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
  now = new Date(),
  limit: number | null = 100,
) {
  const rows = await manager.getRepository(siteActivity).find({
    where: { accountId, occurredAt: MoreThan(activityCutoff(now)) },
    order: { occurredAt: "DESC", id: "DESC" },
    ...(limit !== null && { take: limit }),
  });
  return rows.map(({ id, siteId, channel, action, occurredAt }) => ({
    id,
    siteId,
    channel,
    action,
    outcome:
      action === "upload.infected"
        ? ("blocked" as const)
        : ("completed" as const),
    occurredAt: occurredAt.toISOString(),
  }));
}
export function hasMcpSiteActivity(
  manager: EntityManager,
  accountId: string,
  since: Date,
  now: Date,
) {
  const retained = activityCutoff(now);
  return manager.getRepository(siteActivity).existsBy({
    accountId,
    channel: "mcp",
    occurredAt: And(
      MoreThanOrEqual(since > retained ? since : retained),
      LessThanOrEqual(now),
    ),
  });
}
function activityCutoff(now: Date) {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  return cutoff;
}
export async function pruneSiteActivity(manager: EntityManager, now: Date) {
  await manager
    .getRepository(siteActivity)
    .delete({ occurredAt: LessThanOrEqual(activityCutoff(now)) });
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
