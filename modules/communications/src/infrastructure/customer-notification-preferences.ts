import {
  notificationTypes,
  type NotificationChannel,
  type NotificationPreferenceChange,
  type NotificationType,
} from "@codomain/contracts/notifications";
import { EntitySchema, type EntityManager } from "typeorm";
import { resolveNotificationPreference } from "../domain/notification-preferences.js";

type PreferenceRow = NotificationPreferenceChange & { accountId: string };

export const customerNotificationPreferences = new EntitySchema<PreferenceRow>({
  name: "CustomerNotificationPreference",
  tableName: "communications_customer_notification_preference",
  columns: {
    accountId: { name: "account_id", type: "uuid", primary: true },
    type: { type: "varchar", primary: true },
    channel: { type: "varchar", primary: true },
    enabled: { type: "boolean" },
  },
});

const channels = ["dashboard", "email"] as const;

export async function readNotificationPreferences(
  manager: EntityManager,
  accountId: string,
) {
  const rows = await manager
    .getRepository(customerNotificationPreferences)
    .findBy({ accountId });
  const overrides = new Map(
    rows.map(({ type, channel, enabled }) => [`${type}:${channel}`, enabled]),
  );
  return notificationTypes.flatMap((type) =>
    channels.map((channel) => ({
      type,
      channel,
      ...resolveNotificationPreference(
        type,
        channel,
        overrides.get(`${type}:${channel}`),
      ),
    })),
  );
}

export async function readNotificationPreference(
  manager: EntityManager,
  accountId: string,
  type: NotificationType,
  channel: NotificationChannel,
) {
  const override = await manager
    .getRepository(customerNotificationPreferences)
    .findOneBy({ accountId, type, channel });
  return resolveNotificationPreference(type, channel, override?.enabled);
}

export function readScopedNotificationPreferences(
  manager: EntityManager,
  accountId: string,
) {
  return manager
    .getRepository(customerNotificationPreferences)
    .findBy({ accountId });
}

export async function restoreNotificationPreferences(
  manager: EntityManager,
  archived: Awaited<ReturnType<typeof readScopedNotificationPreferences>>,
) {
  if (archived.length)
    await manager
      .getRepository(customerNotificationPreferences)
      .insert(archived);
}

export async function saveNotificationPreference(
  manager: EntityManager,
  accountId: string,
  change: NotificationPreferenceChange,
) {
  if (resolveNotificationPreference(change.type, change.channel).required)
    return false;
  await manager
    .getRepository(customerNotificationPreferences)
    .upsert({ accountId, ...change }, ["accountId", "type", "channel"]);
  return true;
}
