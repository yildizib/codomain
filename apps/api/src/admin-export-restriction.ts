import type { AdminExportRestriction } from "@codomain/contracts/admin";
import {
  lockActiveAdmin,
  lockVerifiedOwnerForSuspension,
} from "@codomain/identity/composition";
import {
  changeOwnerExportRestriction,
  recordAdminAudit,
  type createLocalDataSource,
} from "@codomain/operations/composition";
import { lockSiteForSuspension } from "@codomain/sites/composition";

export function changeAdminExportRestriction(
  database: ReturnType<typeof createLocalDataSource>,
  actor: Parameters<typeof lockActiveAdmin>[1],
  command: AdminExportRestriction,
) {
  return database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
    const { accountId, siteId, action, reason } = command;
    const owner = await lockVerifiedOwnerForSuspension(manager, accountId);
    if (
      !owner ||
      (siteId && !(await lockSiteForSuspension(manager, accountId, siteId)))
    ) {
      return "not-found";
    }
    const restricted = action === "restrict";
    const changed = await changeOwnerExportRestriction(
      manager,
      accountId,
      siteId ?? null,
      restricted,
    );
    await recordAdminAudit(manager, {
      actor: actor.adminId,
      action: `export.restriction.${action}`,
      outcome: "succeeded",
      occurredAt: new Date(),
      details: {
        accountId,
        ...(siteId && { siteId }),
        scope: siteId ? "site" : "account",
        reason,
        previous: changed === restricted ? "clear" : "restricted",
        next: restricted ? "restricted" : "clear",
      },
    });
    return "accepted";
  });
}
