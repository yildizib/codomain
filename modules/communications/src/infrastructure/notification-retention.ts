import { EntitySchema, type EntityManager } from "typeorm";

export const defaultNotificationRetention = 90;
const key = "default";
export const notificationRetention = new EntitySchema<{
  key: string;
  days: number;
}>({
  name: "NotificationRetention",
  tableName: "communications_notification_retention",
  columns: {
    key: { type: "varchar", primary: true },
    days: { type: "integer" },
  },
});

export async function readNotificationRetention(manager: EntityManager) {
  const setting = await manager
    .getRepository(notificationRetention)
    .findOneBy({ key });
  return setting?.days ?? defaultNotificationRetention;
}

export async function saveNotificationRetention(
  manager: EntityManager,
  days: number,
) {
  await manager
    .getRepository(notificationRetention)
    .upsert({ key, days }, ["key"]);
}
