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
  protectPendingVersionDeletions,
  purgeProtectedOwnerDeletions,
  protectSiteDeletion,
  recordPendingSiteDeletion,
  recordOwnerDeletionChange,
  recordPendingVersionDeletions,
  verifyRecoveryNfsMount,
  withRecoveryLedgerCopies,
  type RecoveryRecordWriter,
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
  lockExistingAccountCapacity,
  lockSiteCapacity,
} from "@codomain/usage/composition";
import type { createWorkerDatabase } from "./database.js";
import { sweepSuspensionCleanup } from "./suspension-cleanup.js";

export function purgeOwnerAccounts(
  manager: Parameters<typeof purgeProtectedOwnerDeletions>[0],
  discardOwnerFiles: (accountId: string) => Promise<void>,
) {
  return purgeProtectedOwnerDeletions(manager, (transaction, accountId) =>
    purgeOwnerAccount(transaction, accountId, discardOwnerFiles),
  );
}

export function purgeOwnerAccount(
  transaction: Parameters<typeof purgeOwnerIdentity>[0],
  accountId: string,
  discardOwnerFiles?: (accountId: string) => Promise<void>,
) {
  return purgeOwnerIdentity(transaction, accountId, async (tokenIds) => {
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
    await discardOwnerFiles?.(accountId);
  });
}

export async function sweepRecoveryRecords(
  database: ReturnType<typeof createWorkerDatabase>,
  ledgerDirectory: string | undefined,
  discardOwnerFiles: (accountId: string) => Promise<void>,
  witnessDirectory?: string,
) {
  await sweepSuspensionCleanup(database);
  const now = new Date();
  await startDueOwnerDeletions(
    database.manager,
    now,
    recordOwnerDeletionChange,
  );
  await expireSiteDeletions(database);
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
        (_ids, versions) =>
          recordPendingVersionDeletions(
            manager,
            { accountId, siteId: version.siteId },
            versions,
            now,
          ),
      );
    });
  }
  if (ledgerDirectory) {
    if (!witnessDirectory)
      throw new Error("The independent recovery witness is unavailable.");
    await withRecoveryLedgerCopies(
      ledgerDirectory,
      witnessDirectory,
      async (mounted, _witness, write) => {
        await protectPendingSiteDeletions(
          database,
          mounted,
          verifyRecoveryNfsMount,
          write,
        );
        await protectPendingOwnerDeletionChanges(
          database.manager,
          mounted,
          verifyRecoveryNfsMount,
          write,
        );
        await purgeOwnerAccounts(database.manager, discardOwnerFiles);
        await protectPendingMcpChanges(
          database.manager,
          mounted,
          verifyRecoveryNfsMount,
          write,
        );
        await protectPendingSuspensionChanges(
          database.manager,
          mounted,
          verifyRecoveryNfsMount,
          write,
        );
        await protectPendingVersionDeletions(
          database.manager,
          mounted,
          write,
          async (transaction, owner, id) => {
            if (
              await lockExistingAccountCapacity(transaction, owner.accountId)
            ) {
              await releaseSnapshotFiles(transaction, owner, [id]);
            }
          },
        );
      },
    );
  }
}

export async function sweepSiteDeletions(
  database: ReturnType<typeof createWorkerDatabase>,
  ledgerDirectory: string | undefined,
  verifyMount: (directory: string) => Promise<void>,
) {
  await expireSiteDeletions(database);
  if (ledgerDirectory)
    await protectPendingSiteDeletions(database, ledgerDirectory, verifyMount);
}

async function expireSiteDeletions(
  database: ReturnType<typeof createWorkerDatabase>,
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
}

async function protectPendingSiteDeletions(
  database: ReturnType<typeof createWorkerDatabase>,
  ledgerDirectory: string,
  verifyMount: (directory: string) => Promise<void>,
  write?: RecoveryRecordWriter,
) {
  const pending = await listPendingSiteDeletions(database.manager);
  if (!pending.length) return;
  await verifyMount(ledgerDirectory);
  for (const entry of pending) {
    await protectSiteDeletion(ledgerDirectory, entry, write);
    await finalizeSiteDeletion(
      database.manager,
      entry.siteId,
      deleteSiteDraft,
      markSiteDeletionProtected,
    );
  }
}
