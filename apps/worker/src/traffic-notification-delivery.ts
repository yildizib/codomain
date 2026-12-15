import {
  readNotificationPreference,
  recordQuotaNotification,
} from "@codomain/communications/composition";
import { readCustomerAlertRecipient } from "@codomain/identity/composition";
import { prepareTrafficNoticeDelivery } from "@codomain/usage/composition";

const noticeLifetimeMs = 90 * 24 * 60 * 60 * 1000;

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
      if (occurredAt.getTime() + noticeLifetimeMs <= now.getTime()) return;
      if (!(await readCustomerAlertRecipient(transaction, accountId))) return;
      const type = threshold === 100 ? "quota-exhausted" : "quota-warning";
      const preference = await readNotificationPreference(
        transaction,
        accountId,
        type,
        "dashboard",
      );
      if (!preference.enabled) return;
      const created = await recordQuotaNotification(
        transaction,
        {
          accountId,
          sourceKey: `traffic:${scope}:${ownerId}:${month}:${threshold}`,
          quota: {
            resource: "traffic",
            scope: scope === "account" ? "pool" : "site",
            siteId: scope === "site" ? ownerId : null,
            threshold,
            usedBytes,
            limitBytes,
          },
          occurredAt,
        },
        noticeLifetimeMs,
      );
      if (created) recipient = accountId;
    },
  );
  if (recipient) await notify(recipient);
  return prepared;
}
