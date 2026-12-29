import { randomUUID } from "node:crypto";
import {
  EntitySchema,
  LessThan,
  Like,
  type DataSource,
  type EntityManager,
} from "typeorm";

export interface AdminAuditEvent {
  actor: string;
  action: string;
  outcome: "succeeded" | "denied" | "failed";
  occurredAt: Date;
  details?: {
    accountId?: string;
    siteId?: string;
    adminId?: string;
    reason?: string;
    previous?: string;
    next?: string;
    scope?: "platform" | "account" | "site" | "version";
    versionId?: string;
    dueAt?: string;
    authorizationId?: string;
    backupManifestSha256?: string;
    previewSha256?: string;
    preRestoreBackupId?: string;
    preRestoreBackupSha256?: string;
    affectedAccounts?: number;
    requirePasswordRenewal?: boolean;
    mailId?: string;
    mailTemplate?: string;
    language?: "en" | "tr";
    announcementId?: string;
    announcementVersion?: number;
  };
}

export const adminAudit = new EntitySchema<AdminAuditEvent & { id: string }>({
  name: "AdminAudit",
  tableName: "operations_admin_audit",
  columns: {
    id: { type: "uuid", primary: true },
    occurredAt: { name: "occurred_at", type: "timestamptz" },
    actor: { type: "varchar" },
    action: { type: "varchar" },
    outcome: { type: "varchar" },
    details: { type: "jsonb", nullable: true },
  },
  indices: [
    { name: "ix_operations_admin_audit_time", columns: ["occurredAt"] },
  ],
});

export async function recordAdminAudit(
  manager: EntityManager,
  event: AdminAuditEvent,
  id: string = randomUUID(),
) {
  await manager.getRepository(adminAudit).insert({ id, ...event });
}

export interface AdminAuditCursor {
  occurredAt: Date;
  id: string;
}

export async function listAdminAudit(
  manager: EntityManager,
  query: { action?: string; cursor?: AdminAuditCursor; limit: number },
) {
  const actions = query.action
    ? [
        { action: query.action },
        {
          action: Like(`${query.action.replace(/[\\%_]/g, (c) => `\\${c}`)}.%`),
        },
      ]
    : [{}];
  const { cursor } = query;
  const cursors = cursor
    ? [
        { occurredAt: LessThan(cursor.occurredAt) },
        { occurredAt: cursor.occurredAt, id: LessThan(cursor.id) },
      ]
    : [{}];
  const rows = await manager.getRepository(adminAudit).find({
    where: actions.flatMap((action) =>
      cursors.map((position) => ({ ...action, ...position })),
    ),
    order: { occurredAt: "DESC", id: "DESC" },
    take: query.limit + 1,
  });
  const entries = rows.slice(0, query.limit);
  const last = entries.at(-1);
  return {
    entries,
    next:
      rows.length > query.limit && last
        ? { occurredAt: last.occurredAt, id: last.id }
        : null,
  };
}

export function findAdminAudit(
  manager: EntityManager,
  id: string,
  actor: string,
) {
  return manager.getRepository(adminAudit).findOneBy({ id, actor });
}

export async function hasVerifiedRestoreLoad(
  manager: EntityManager,
  id: string,
  point: string,
  manifestSha256: string,
) {
  const audit = await manager.getRepository(adminAudit).findOneBy({
    id,
    actor: "recovery-cli",
    action: "recovery.load.verified",
    outcome: "succeeded",
  });
  return (
    audit?.details?.previous === point &&
    audit.details.backupManifestSha256 === manifestSha256
  );
}

export async function pruneAdminAudit(database: DataSource, now: Date) {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(now.getUTCFullYear() - 2);
  await database
    .getRepository(adminAudit)
    .delete({ occurredAt: LessThan(cutoff) });
}
