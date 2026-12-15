import {
  readNotificationPreference,
  recordQuotaMail,
  recordQuotaNotification,
} from "@codomain/communications/composition";
import { recordStorageCrossings } from "@codomain/usage/composition";

export async function recordCommittedStorageNotices(
  manager: Parameters<typeof recordStorageCrossings>[0],
  scope: Parameters<typeof recordStorageCrossings>[1],
  usage: Parameters<typeof recordStorageCrossings>[2],
  limits: Parameters<typeof recordStorageCrossings>[3],
  now: Date,
) {
  const notices = await recordStorageCrossings(
    manager,
    scope,
    usage,
    limits,
    now,
  );
  for (const notice of notices) {
    const {
      id,
      accountId,
      siteId,
      threshold,
      usedBytes,
      limitBytes,
      occurredAt,
    } = notice;
    const quota = {
      resource: "storage",
      scope: siteId ? "site" : "pool",
      siteId,
      threshold,
      usedBytes,
      limitBytes,
    } as const;
    const type = threshold === 100 ? "quota-exhausted" : "quota-warning";
    const dashboard = await readNotificationPreference(
      manager,
      accountId,
      type,
      "dashboard",
    );
    if (dashboard.enabled) {
      await recordQuotaNotification(manager, {
        accountId,
        sourceKey: `storage:${id}`,
        quota,
        occurredAt,
      });
    }
    const email = await readNotificationPreference(
      manager,
      accountId,
      type,
      "email",
    );
    if (email.enabled) await recordQuotaMail(manager, accountId, quota, now);
  }
}
