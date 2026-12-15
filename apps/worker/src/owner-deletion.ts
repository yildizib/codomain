import {
  deleteOwnerBlobRecords,
  deleteSiteDraft,
  readSiteDraft,
  type PrivateUploadFiles,
} from "@codomain/content/composition";
import { purgeOwnerIdentity } from "@codomain/identity/composition";
import {
  deleteOwnerActivity,
  purgeProtectedOwnerDeletions,
} from "@codomain/operations/composition";
import { deleteSiteDraftLinks } from "@codomain/publishing/composition";
import { deleteOwnerSites } from "@codomain/sites/composition";
import { deleteOwnerUsage } from "@codomain/usage/composition";

type Manager = Parameters<typeof purgeProtectedOwnerDeletions>[0];

export function purgeOwnerAccounts(
  manager: Manager,
  files: Pick<PrivateUploadFiles, "discardVerifiedAccount">,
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
      await deleteOwnerBlobRecords(transaction, accountId);
      await files.discardVerifiedAccount(accountId);
    }),
  );
}
