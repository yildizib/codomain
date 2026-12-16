import { randomUUID } from "node:crypto";
import { recordSuspensionNotification } from "@codomain/communications/composition";
import type { AdminSuspension } from "@codomain/contracts/admin";
import {
  lockActiveAdmin,
  lockVerifiedOwnerForSuspension,
  saveOwnerSuspension,
} from "@codomain/identity/composition";
import {
  recordAdminAudit,
  recordCriticalIntent,
  recordSuspensionChange,
  type createLocalDataSource,
} from "@codomain/operations/composition";
import {
  lockSiteForSuspension,
  saveSiteSuspension,
} from "@codomain/sites/composition";

export function changeAdminSuspension(
  database: ReturnType<typeof createLocalDataSource>,
  actor: Parameters<typeof lockActiveAdmin>[1],
  command: AdminSuspension,
) {
  return database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
    const { accountId, siteId, reason } = command;
    const owner = await lockVerifiedOwnerForSuspension(manager, accountId);
    if (!owner) return "not-found";
    const target = siteId
      ? await lockSiteForSuspension(manager, accountId, siteId)
      : owner;
    if (!target) return "not-found";
    const now = new Date();
    const suspendedAt = command.action === "suspend" ? now : null;
    const endsAt =
      command.action === "suspend" && command.endsAt
        ? new Date(command.endsAt)
        : null;
    if (endsAt && endsAt <= now) return "invalid";
    if (!suspendedAt && !target.suspendedAt) return "unchanged";
    const result = siteId
      ? await saveSiteSuspension(manager, siteId, suspendedAt, endsAt)
      : await saveOwnerSuspension(manager, accountId, suspendedAt, endsAt);
    if (result.affected !== 1)
      throw new Error("Suspension target was not updated.");
    await recordSuspensionChange(manager, {
      accountId,
      siteId: siteId ?? null,
      suspendedAt,
      endsAt,
      occurredAt: now,
    });
    await recordAdminAudit(manager, {
      actor: actor.adminId,
      action: siteId
        ? `site.suspension.${command.action}`
        : `account.suspension.${command.action}`,
      outcome: "succeeded",
      occurredAt: now,
      details: {
        accountId,
        ...(siteId && { siteId }),
        reason,
        previous: target.suspendedAt
          ? (target.suspensionEndsAt?.toISOString() ?? "indefinite")
          : "clear",
        next: suspendedAt ? (endsAt?.toISOString() ?? "indefinite") : "clear",
      },
    });
    if (suspendedAt) {
      const suspensionId = randomUUID();
      await recordSuspensionNotification(manager, {
        accountId,
        suspensionId,
        suspensionScope: siteId ? "site" : "account",
        occurredAt: now,
      });
      await recordCriticalIntent(manager, suspensionId, now);
    }
    return "changed";
  });
}
