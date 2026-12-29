import {
  readScopedNotificationPreferences,
  restoreNotificationPreferences,
} from "@codomain/communications/composition";
import {
  deleteSiteDraft,
  discardSiteDraftLease,
  releaseSiteSnapshotFiles,
} from "@codomain/content/composition";
import {
  insertScopedRestoreAccount,
  readScopedRestoreAccount,
  replaceScopedRestoreAccount,
} from "@codomain/identity/composition";
import { hasPermanentOwnerDeletion } from "@codomain/operations/composition";
import {
  deleteSiteDraftLinks,
  retireVersionCounter,
} from "@codomain/publishing/composition";
import {
  listOwnedSites,
  replaceScopedRestoreSites,
} from "@codomain/sites/composition";
import {
  applyScopedRestore,
  type Manager,
  type ScopedRestoreInput,
} from "./apply-scoped-restore.js";
import {
  backupSiteState,
  changeSiteSlots,
  readArchivedSiteState,
  readScopedSiteState,
  replaceSiteState,
} from "./scoped-site-state.js";

// A purging site is already being deleted permanently and is left alone.
async function listScopedSiteIds(manager: Manager, accountId: string) {
  return (await listOwnedSites(manager, accountId))
    .filter(({ state }) => state !== "purging")
    .map(({ id }) => id)
    .sort();
}

export async function applyScopedAccount(input: ScopedRestoreInput) {
  const { command, evidence, currentFiles } = input;
  const { target } = command;
  if (
    target.scope !== "account" ||
    command.backupManifestSha256 !== evidence.manifestSha256
  ) {
    throw new Error(
      "This replacement requires the exact verified account scope and manifest.",
    );
  }
  const { accountId } = target;

  return applyScopedRestore(input, {
    async read(active, source) {
      if (await hasPermanentOwnerDeletion(active, accountId))
        throw new Error("The selected account was permanently deleted.");
      const existing = await readScopedRestoreAccount(active, accountId);
      const account = await readScopedRestoreAccount(source, accountId);
      if (!account)
        throw new Error("The selected account is unavailable in the archive.");
      const before = [];
      for (const siteId of await listScopedSiteIds(active, accountId))
        before.push({
          siteId,
          state: await readScopedSiteState(active, accountId, siteId),
        });
      const after = [];
      for (const siteId of await listScopedSiteIds(source, accountId))
        after.push(
          await readArchivedSiteState(active, source, accountId, siteId),
        );
      return {
        before: { account: existing, sites: before },
        after: {
          account,
          notifications: await readScopedNotificationPreferences(
            source,
            accountId,
          ),
          sites: after,
        },
      };
    },
    backup({ account, sites }) {
      const saved = sites.map(({ state }) => backupSiteState(state));
      return {
        state: { target, account, sites: saved.map(({ state }) => state) },
        files: saved.flatMap(({ files }) => files),
      };
    },
    files: ({ sites }) =>
      sites.flatMap(({ snapshots }) => snapshots.flatMap(({ files }) => files)),
    absentOwner: {
      matches: ({ account }) => account === null,
      async restore(active, { account, notifications }) {
        await insertScopedRestoreAccount(active, account);
        await restoreNotificationPreferences(active, notifications);
      },
    },
    async replace(active, { before, after }, context) {
      if (before.account)
        await replaceScopedRestoreAccount(active, after.account);
      const kept = new Set(after.sites.map(({ site }) => site.id));
      const removed = before.sites.filter(({ siteId }) => !kept.has(siteId));
      for (const { siteId, state } of removed) {
        await retireVersionCounter(active, { accountId, siteId });
        await deleteSiteDraftLinks(active, siteId, state.draft?.id);
        await discardSiteDraftLease(active, siteId);
        await deleteSiteDraft(active, siteId);
        await releaseSiteSnapshotFiles(active, { accountId, siteId });
      }
      await changeSiteSlots(
        context.capacity,
        await replaceScopedRestoreSites(
          active,
          accountId,
          after.sites.map(({ site }) => site),
          removed.map(({ siteId }) => siteId),
          context.now,
        ),
      );
      for (const { site, ...state } of after.sites)
        await replaceSiteState(
          active,
          { accountId, siteId: site.id },
          state,
          currentFiles,
          context,
        );
    },
  });
}
