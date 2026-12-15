import { randomUUID } from "node:crypto";
import { EntitySchema, type EntityManager } from "typeorm";
import { recordCriticalIntent } from "./critical-jobs.js";

export interface UploadAlertRow {
  id: string;
  accountId: string;
  recipient: "customer" | "admin";
}

export const uploadAlerts = new EntitySchema<UploadAlertRow>({
  name: "UploadAlert",
  tableName: "operations_upload_alert",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    recipient: { type: "varchar" },
  },
});

export async function recordUploadAlerts(
  manager: EntityManager,
  accountId: string,
  now: Date,
) {
  for (const recipient of ["customer", "admin"] as const) {
    const id = randomUUID();
    await manager
      .getRepository(uploadAlerts)
      .insert({ id, accountId, recipient });
    await recordCriticalIntent(manager, id, now);
  }
}

export function readUploadAlert(manager: EntityManager, id: string) {
  return manager.getRepository(uploadAlerts).findOneBy({ id });
}
