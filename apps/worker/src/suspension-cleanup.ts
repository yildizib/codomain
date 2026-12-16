import { discardSiteDraftLease } from "@codomain/content/composition";
import {
  finishOwnerSuspensionCleanup,
  lockVerifiedOwnerForSuspension,
  pendingOwnerSuspensionCleanup,
} from "@codomain/identity/composition";
import {
  finishSiteSuspensionCleanup,
  lockSiteForSuspension,
  ownedSitesForSuspensionCleanup,
  pendingSiteSuspensionCleanup,
} from "@codomain/sites/composition";
import { lockAccountCapacity } from "@codomain/usage/composition";
import type { createWorkerDatabase } from "./database.js";

export async function sweepSuspensionCleanup(
  database: ReturnType<typeof createWorkerDatabase>,
) {
  for (const { id: accountId } of await pendingOwnerSuspensionCleanup(
    database.manager,
  )) {
    await database.transaction(async (manager) => {
      await lockAccountCapacity(manager, accountId);
      const owner = await lockVerifiedOwnerForSuspension(manager, accountId);
      if (!owner?.suspensionCleanupPending) return;
      // All owner mutations must acquire the account lock before changing a site.
      for (const { id } of await ownedSitesForSuspensionCleanup(
        manager,
        accountId,
      ))
        await discardSiteDraftLease(manager, id);
      await finishOwnerSuspensionCleanup(manager, accountId);
    });
  }
  for (const { id: siteId, accountId } of await pendingSiteSuspensionCleanup(
    database.manager,
  )) {
    await database.transaction(async (manager) => {
      await lockAccountCapacity(manager, accountId);
      if (!(await lockVerifiedOwnerForSuspension(manager, accountId))) return;
      const site = await lockSiteForSuspension(manager, accountId, siteId);
      if (!site?.suspensionCleanupPending) return;
      await discardSiteDraftLease(manager, siteId);
      await finishSiteSuspensionCleanup(manager, siteId);
    });
  }
}
