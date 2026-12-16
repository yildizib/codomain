import { readFile, realpath } from "node:fs/promises";
import {
  deleteOwnerBlobRecords,
  deleteOwnerUploadPolicy,
  deleteSiteDraft,
  readSiteDraft,
  releaseSnapshotFiles,
} from "@codomain/content/composition";
import {
  lockVerifiedSiteOwner,
  lockVerifiedOwnerForSuspension,
  purgeOwnerIdentity,
  startDueOwnerDeletions,
} from "@codomain/identity/composition";
import {
  deleteOwnerActivity,
  listPendingSiteDeletions,
  markSiteDeletionProtected,
  protectPendingMcpChanges,
  protectPendingOwnerDeletionChanges,
  protectPendingSuspensionChanges,
  purgeProtectedOwnerDeletions,
  protectSiteDeletion,
  recordPendingSiteDeletion,
  recordOwnerDeletionChange,
} from "@codomain/operations/composition";
import {
  deleteOwnerSites,
  finalizeSiteDeletion,
  lockOwnedActiveSite,
  PostgresSitePurge,
  readSiteAccountId,
} from "@codomain/sites/composition";
import {
  changeVersionLifecycle,
  deleteSiteDraftLinks,
  listExpiredVersions,
  saveVersionLimit,
} from "@codomain/publishing/composition";
import {
  deleteOwnerUsage,
  deleteOwnerMcpAdmissionPolicy,
  lockAccountCapacity,
  lockSiteCapacity,
} from "@codomain/usage/composition";
import type { createWorkerDatabase } from "./database.js";
import { sweepSuspensionCleanup } from "./suspension-cleanup.js";

export function purgeOwnerAccounts(
  manager: Parameters<typeof purgeProtectedOwnerDeletions>[0],
  discardOwnerFiles: (accountId: string) => Promise<void>,
) {
  return purgeProtectedOwnerDeletions(manager, (transaction, accountId) =>
    purgeOwnerIdentity(transaction, accountId, async (tokenIds) => {
      const ownedSites = await deleteOwnerSites(
        transaction,
        accountId,
        async (owner, siteId) => {
          const draft = await readSiteDraft(owner, siteId);
          await deleteSiteDraftLinks(owner, siteId, draft?.id);
          await deleteSiteDraft(owner, siteId);
        },
      );
      const historicalSites = await deleteOwnerActivity(transaction, accountId);
      const siteIds = [...new Set([...ownedSites, ...historicalSites])];
      await deleteOwnerUsage(transaction, accountId, siteIds, tokenIds);
      await deleteOwnerMcpAdmissionPolicy(transaction, accountId);
      await deleteOwnerBlobRecords(transaction, accountId);
      await deleteOwnerUploadPolicy(transaction, accountId);
      await saveVersionLimit(transaction, accountId, null);
      await discardOwnerFiles(accountId);
    }),
  );
}

export async function verifyRecoveryLedgerMount(directory: string) {
  const target = await realpath(directory);
  const mounts = await readFile("/proc/self/mountinfo", "utf8");
  const mounted = mounts
    .split("\n")
    .some(
      (line) =>
        line
          .split(" ")[4]
          ?.replace(/\\([0-7]{3})/g, (_, code: string) =>
            String.fromCharCode(Number.parseInt(code, 8)),
          ) === target,
    );
  if (target === "/" || !mounted) {
    throw new Error("The independent recovery ledger mount is unavailable.");
  }
}

export async function sweepRecoveryRecords(
  database: ReturnType<typeof createWorkerDatabase>,
  ledgerDirectory: string | undefined,
  discardOwnerFiles: (accountId: string) => Promise<void>,
) {
  await sweepSuspensionCleanup(database);
  await sweepSiteDeletions(
    database,
    ledgerDirectory,
    verifyRecoveryLedgerMount,
  );
  const now = new Date();
  await startDueOwnerDeletions(
    database.manager,
    now,
    recordOwnerDeletionChange,
  );
  for (const version of await listExpiredVersions(database.manager, now)) {
    const accountId = await readSiteAccountId(database.manager, version.siteId);
    if (!accountId) continue;
    await database.transaction(async (manager) => {
      await lockAccountCapacity(manager, accountId);
      if (!(await lockVerifiedSiteOwner(manager, accountId))) return;
      if (
        !(await lockOwnedActiveSite(
          manager,
          accountId,
          version.siteId,
          "pessimistic_write",
        ))
      )
        return;
      await changeVersionLifecycle(
        manager,
        version.siteId,
        {
          action: "purge",
          versionIds: [version.id],
          expiredOnly: true,
        },
        now,
        (ids) =>
          releaseSnapshotFiles(
            manager,
            { accountId, siteId: version.siteId },
            ids,
          ),
      );
    });
  }
  if (ledgerDirectory) {
    await protectPendingOwnerDeletionChanges(
      database.manager,
      ledgerDirectory,
      verifyRecoveryLedgerMount,
    );
    await purgeOwnerAccounts(database.manager, discardOwnerFiles);
    await protectPendingMcpChanges(
      database.manager,
      ledgerDirectory,
      verifyRecoveryLedgerMount,
    );
    await protectPendingSuspensionChanges(
      database.manager,
      ledgerDirectory,
      verifyRecoveryLedgerMount,
    );
  }
}

export async function sweepSiteDeletions(
  database: ReturnType<typeof createWorkerDatabase>,
  ledgerDirectory: string | undefined,
  verifyMount: (directory: string) => Promise<void>,
) {
  const purge = new PostgresSitePurge(database.manager, {
    lockEligibleOwner: lockVerifiedSiteOwner,
    recordPending: recordPendingSiteDeletion,
  });
  await purge.expire(new Date());
  await purge.expireAdministratorDeletions(
    new Date(),
    async (manager, accountId) => {
      const capacity = await lockSiteCapacity(manager, accountId);
      if (!(await lockVerifiedOwnerForSuspension(manager, accountId)))
        return undefined;
      return capacity.release;
    },
  );
  if (!ledgerDirectory) return;
  const pending = await listPendingSiteDeletions(database.manager);
  if (!pending.length) return;
  await verifyMount(ledgerDirectory);
  for (const entry of pending) {
    await protectSiteDeletion(ledgerDirectory, entry);
    await finalizeSiteDeletion(
      database.manager,
      entry.siteId,
      deleteSiteDraft,
      markSiteDeletionProtected,
    );
  }
}
