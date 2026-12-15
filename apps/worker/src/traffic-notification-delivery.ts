import {
  readNotificationPreference,
  readNotificationRetention,
  recordQuotaMail,
  recordQuotaNotification,
} from "@codomain/communications/composition";
import { readCustomerAlertRecipient } from "@codomain/identity/composition";
import { prepareTrafficNoticeDelivery } from "@codomain/usage/composition";

export async function deliverNextDashboardTrafficNotice(
  manager: Parameters<typeof prepareTrafficNoticeDelivery>[0],
  now: Date,
  notify: (accountId: string) => Promise<unknown>,
) {
  let recipient: string | undefined;
  const prepared = await prepareTrafficNoticeDelivery(
    manager,
    now,
    async (transaction, notice) => {
      const {
        accountId,
        scope,
        ownerId,
        month,
        threshold,
        occurredAt,
        usedBytes,
        limitBytes,
      } = notice;
      if (!(await readCustomerAlertRecipient(transaction, accountId))) return;
      const type = threshold === 100 ? "quota-exhausted" : "quota-warning";
      const dashboard = await readNotificationPreference(
        transaction,
        accountId,
        type,
        "dashboard",
      );
      const quota = {
        resource: "traffic",
        scope: scope === "account" ? "pool" : "site",
        siteId: scope === "site" ? ownerId : null,
        threshold,
        usedBytes,
        limitBytes,
      } as const;
      const lifetimeMs =
        (await readNotificationRetention(transaction)) * 24 * 60 * 60 * 1000;
      if (
        dashboard.enabled &&
        occurredAt.getTime() + lifetimeMs > now.getTime() &&
        (await recordQuotaNotification(
          transaction,
          {
            accountId,
            sourceKey: `traffic:${scope}:${ownerId}:${month}:${threshold}`,
            quota,
            occurredAt,
          },
          lifetimeMs,
        ))
      ) {
        recipient = accountId;
      }
      if (month === now.toISOString().slice(0, 7)) {
        const email = await readNotificationPreference(
          transaction,
          accountId,
          type,
          "email",
        );
        if (email.enabled)
          await recordQuotaMail(transaction, accountId, quota, now);
      }
    },
  );
  if (recipient) await notify(recipient);
  return prepared;
}
