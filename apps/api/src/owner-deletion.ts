import {
  changeOwnerDeletion,
  deactivateOwnedMcpCredentials,
} from "@codomain/identity/composition";
import { discardSiteDraftLease } from "@codomain/content/composition";
import { recordMcpSecurityChange } from "@codomain/operations/composition";
import {
  clearLiveSelection,
  revokeDraftLink,
} from "@codomain/publishing/composition";
import { takeOwnedSitesOffline } from "@codomain/sites/composition";

type Manager = Parameters<typeof changeOwnerDeletion>[0];

export async function applyOwnerDeletion(
  transaction: Manager,
  owner: Parameters<typeof changeOwnerDeletion>[1],
  action: Parameters<typeof changeOwnerDeletion>[2],
) {
  const result = await changeOwnerDeletion(transaction, owner, action);
  if (result.status === "scheduled") {
    await deactivateOwnedMcpCredentials(
      transaction,
      owner.id,
      result.at,
      recordMcpSecurityChange,
    );
    for (const siteId of await takeOwnedSitesOffline(transaction, owner.id)) {
      await discardSiteDraftLease(transaction, siteId);
      await revokeDraftLink(transaction, siteId);
      await clearLiveSelection(transaction, siteId);
    }
  }
  return result;
}
