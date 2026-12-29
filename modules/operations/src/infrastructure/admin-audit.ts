import { randomUUID } from "node:crypto";
import {
  EntitySchema,
  LessThan,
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
