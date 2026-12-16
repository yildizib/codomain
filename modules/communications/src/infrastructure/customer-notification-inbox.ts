import { randomUUID } from "node:crypto";
import type {
  NotificationInboxCommand,
  QuotaNotification,
} from "@codomain/contracts/notifications";
import {
  EntitySchema,
  IsNull,
  LessThanOrEqual,
  MoreThan,
  type EntityManager,
} from "typeorm";

import { readNotificationRetention } from "./notification-retention.js";

export const notificationUpdatesChannel = "communications:notification-updates";
type AdministrativeKind =
  | "account-deletion-scheduled"
  | "account-deletion-cancelled"
  | "site-deletion-scheduled"
  | "site-deletion-cancelled"
  | "sessions-ended"
  | "password-renewal-required"
  | "mcp-tokens-revoked";

export const customerNotifications = new EntitySchema<{
  id: string;
  accountId: string;
  sourceKey: string;
  quota: QuotaNotification | null;
  archiveId: string | null;
  supportId: string | null;
  suspensionId: string | null;
  suspensionScope: "account" | "site" | null;
  administrativeId: string | null;
  administrativeKind: AdministrativeKind | null;
  occurredAt: Date;
  expiresAt: Date;
  readAt: Date | null;
  deletedAt: Date | null;
}>({
  name: "CustomerNotification",
  tableName: "communications_customer_notification",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    sourceKey: { name: "source_key", type: "varchar" },
    quota: { type: "jsonb", nullable: true },
    archiveId: { name: "archive_id", type: "uuid", nullable: true },
    supportId: { name: "support_id", type: "uuid", nullable: true },
    suspensionId: { name: "suspension_id", type: "uuid", nullable: true },
    administrativeId: {
      name: "administrative_id",
      type: "uuid",
      nullable: true,
    },
    administrativeKind: {
      name: "administrative_kind",
      type: "varchar",
      nullable: true,
    },
    suspensionScope: {
      name: "suspension_scope",
      type: "varchar",
      nullable: true,
    },
    occurredAt: { name: "occurred_at", type: "timestamptz" },
    expiresAt: { name: "expires_at", type: "timestamptz" },
    readAt: { name: "read_at", type: "timestamptz", nullable: true },
    deletedAt: { name: "deleted_at", type: "timestamptz", nullable: true },
  },
  uniques: [
    {
      name: "uq_customer_notification_source",
      columns: ["accountId", "sourceKey"],
    },
  ],
  indices: [
    {
      name: "ix_customer_notification_owner_time",
      columns: ["accountId", "occurredAt"],
    },
    { name: "ix_customer_notification_expiry", columns: ["expiresAt"] },
  ],
});

function visible(accountId: string, now: Date) {
  return { accountId, deletedAt: IsNull(), expiresAt: MoreThan(now) };
}

export async function readNotificationInbox(
  manager: EntityManager,
  accountId: string,
  now: Date,
) {
  return manager.transaction("REPEATABLE READ", async (transaction) => {
    const repository = transaction.getRepository(customerNotifications);
    const where = visible(accountId, now);
    const unread = await repository.countBy({ ...where, readAt: IsNull() });
    const rows = await repository.find({
      where,
      order: { occurredAt: "DESC", id: "DESC" },
      take: 50,
    });
    return {
      unread,
      notifications: rows.map(
        ({
          id,
          quota,
          archiveId,
          supportId,
          suspensionScope,
          administrativeKind,
          occurredAt,
          readAt,
        }) => {
          const entry = {
            id,
            occurredAt: occurredAt.toISOString(),
            readAt: readAt?.toISOString() ?? null,
          };
          if (quota) return { ...entry, quota };
          if (archiveId) return { ...entry, archiveId };
          if (supportId) return { ...entry, supportStarted: true as const };
          if (suspensionScope) return { ...entry, suspensionScope };
          if (administrativeKind) return { ...entry, administrativeKind };
          throw new Error("Customer notification has no payload.");
        },
      ),
    };
  });
}

export async function updateNotificationInbox(
  manager: EntityManager,
  accountId: string,
  command: NotificationInboxCommand,
  now: Date,
) {
  const repository = manager.getRepository(customerNotifications);
  const scope = visible(accountId, now);
  if (command.action === "delete") {
    const outcome = await repository.update(
      { ...scope, id: command.id },
      { deletedAt: now },
    );
    return (outcome.affected ?? 0) > 0;
  }
  const unread = { ...scope, readAt: IsNull() };
  const outcome = await repository.update(
    command.action === "read-all" ? unread : { ...unread, id: command.id },
    { readAt: now },
  );
  return (outcome.affected ?? 0) > 0;
}

export function recordQuotaNotification(
  manager: EntityManager,
  entry: {
    accountId: string;
    sourceKey: string;
    quota: QuotaNotification;
    occurredAt: Date;
  },
  lifetimeMs?: number,
) {
  return recordNotification(manager, entry, lifetimeMs);
}

export function recordArchiveReadyNotification(
  manager: EntityManager,
  entry: { accountId: string; archiveId: string; occurredAt: Date },
) {
  return recordNotification(manager, {
    ...entry,
    sourceKey: `export:${entry.archiveId}`,
  });
}

export function recordSupportStartedNotification(
  manager: EntityManager,
  entry: { accountId: string; supportId: string; occurredAt: Date },
) {
  return recordNotification(manager, {
    ...entry,
    sourceKey: `support:${entry.supportId}`,
  });
}

export function readSupportStartedRecipient(
  manager: EntityManager,
  supportId: string,
) {
  return manager.getRepository(customerNotifications).findOne({
    where: { supportId },
    select: { accountId: true },
  });
}

export function recordSuspensionNotification(
  manager: EntityManager,
  entry: {
    accountId: string;
    suspensionId: string;
    suspensionScope: "account" | "site";
    occurredAt: Date;
  },
) {
  return recordNotification(manager, {
    ...entry,
    sourceKey: `suspension:${entry.suspensionId}`,
  });
}

export function readSuspensionRecipient(
  manager: EntityManager,
  suspensionId: string,
) {
  return manager.getRepository(customerNotifications).findOne({
    where: { suspensionId },
    select: { accountId: true, suspensionScope: true },
  });
}

export function recordAdministrativeNotification(
  manager: EntityManager,
  entry: {
    accountId: string;
    administrativeId: string;
    administrativeKind: AdministrativeKind;
    occurredAt: Date;
  },
) {
  return recordNotification(manager, {
    ...entry,
    sourceKey: `administrative:${entry.administrativeId}`,
  });
}

export function readAdministrativeRecipient(
  manager: EntityManager,
  administrativeId: string,
) {
  return manager.getRepository(customerNotifications).findOne({
    where: { administrativeId },
    select: { accountId: true, administrativeKind: true },
  });
}

async function recordNotification(
  manager: EntityManager,
  entry: {
    accountId: string;
    sourceKey: string;
    occurredAt: Date;
  } & (
    | { quota: QuotaNotification }
    | { archiveId: string }
    | { supportId: string }
    | { suspensionId: string; suspensionScope: "account" | "site" }
    | { administrativeId: string; administrativeKind: AdministrativeKind }
  ),
  lifetimeMs?: number,
) {
  const retentionMs =
    lifetimeMs ??
    (await readNotificationRetention(manager)) * 24 * 60 * 60 * 1000;
  const outcome = await manager
    .getRepository(customerNotifications)
    .createQueryBuilder()
    .insert()
    .values({
      ...entry,
      id: randomUUID(),
      expiresAt: new Date(entry.occurredAt.getTime() + retentionMs),
    })
    .orIgnore()
    .returning(["id"])
    .execute();
  return Array.isArray(outcome.raw) && outcome.raw.length > 0;
}

export async function pruneNotifications(manager: EntityManager, now: Date) {
  await manager
    .getRepository(customerNotifications)
    .delete({ expiresAt: LessThanOrEqual(now) });
}
