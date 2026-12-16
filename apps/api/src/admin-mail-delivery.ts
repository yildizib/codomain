import type { MailDeliveryPolicy } from "@codomain/contracts/mail-delivery";
import {
  readNotificationPreference,
  resendFailedQuotaMail,
  saveMailDeliveryPolicy,
} from "@codomain/communications/composition";
import { readRetainedStorageUsage } from "@codomain/content/composition";
import {
  existsVerifiedOwner,
  lockActiveAdmin,
} from "@codomain/identity/composition";
import {
  recordAdminAudit,
  type createLocalDataSource,
} from "@codomain/operations/composition";
import { readActiveSiteAddress } from "@codomain/sites/composition";
import {
  currentTrafficQuota,
  readStorageLimits,
} from "@codomain/usage/composition";

type Database = ReturnType<typeof createLocalDataSource>;
type Administrator = Parameters<typeof lockActiveAdmin>[1];

export function changeMailDeliveryPolicy(
  database: Database,
  actor: Administrator,
  settings: MailDeliveryPolicy,
) {
  return database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return false;
    await saveMailDeliveryPolicy(manager, settings);
    await recordAdminAudit(manager, {
      actor: actor.adminId,
      action: "mail.delivery-policy",
      outcome: "succeeded",
      occurredAt: new Date(),
      details: { next: JSON.stringify(settings) },
    });
    return true;
  });
}

export function resendQuotaMail(
  database: Database,
  actor: Administrator,
  ids: string[],
) {
  return database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return undefined;
    const now = new Date();
    const queued: string[] = [];
    for (const id of [...new Set(ids)].sort()) {
      const accepted = await resendFailedQuotaMail(
        manager,
        id,
        now,
        async (mail) => {
          if (!(await existsVerifiedOwner(manager, mail.accountId)))
            return undefined;
          const { siteId, threshold } = mail.quota;
          if (
            siteId &&
            (await readActiveSiteAddress(manager, siteId))?.accountId !==
              mail.accountId
          )
            return undefined;
          const preference = await readNotificationPreference(
            manager,
            mail.accountId,
            threshold === 100 ? "quota-exhausted" : "quota-warning",
            "email",
          );
          if (!preference.enabled) return undefined;
          if (mail.quota.resource === "traffic")
            return currentTrafficQuota(manager, mail.accountId, siteId, now);

          const limits = await readStorageLimits(
            manager,
            mail.accountId,
            siteId,
          );
          const limit = siteId ? limits.siteBytes : limits.accountBytes;
          if (limit === null) return undefined;
          const used = await readRetainedStorageUsage(
            manager,
            mail.accountId,
            siteId,
          );
          return { usedBytes: String(used), limitBytes: String(limit) };
        },
      );
      if (accepted) queued.push(id);
      await recordAdminAudit(manager, {
        actor: actor.adminId,
        action: "mail.quota.resend",
        outcome: accepted ? "succeeded" : "denied",
        occurredAt: now,
        details: { mailId: id },
      });
    }
    return { queued };
  });
}
