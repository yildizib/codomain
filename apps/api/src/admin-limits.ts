import type { AdminLimit } from "@codomain/contracts/admin";
import { saveUploadLimit } from "@codomain/content/composition";
import { saveVersionLimit } from "@codomain/publishing/composition";
import {
  existsVerifiedOwner,
  lockActiveAdmin,
  lockVerifiedOwnerForSuspension,
  saveMcpCredentialLimit,
  savePanelSessionLimit,
} from "@codomain/identity/composition";
import {
  recordAdminAudit,
  saveOwnerExportCooldown,
  type createLocalDataSource,
} from "@codomain/operations/composition";
import {
  lockAccountCapacity,
  saveMcpAdmissionLimit,
  scheduleSiteTrafficLimit,
  saveAccountStorageLimit,
  saveSiteAddressChangeLimit,
  saveSiteCapacityLimit,
} from "@codomain/usage/composition";

const saveLimit = {
  "panel-sessions": savePanelSessionLimit,
  "mcp-tokens": saveMcpCredentialLimit,
  "site-slots": saveSiteCapacityLimit,
  "subdomain-changes": saveSiteAddressChangeLimit,
  "account-storage-bytes": saveAccountStorageLimit,
  "export-cooldown-hours": saveOwnerExportCooldown,
  "versions-per-site": saveVersionLimit,
  "monthly-site-traffic-bytes": scheduleSiteTrafficLimit,
  "mcp-account-requests": (...args: LimitArguments) =>
    saveMcpAdmissionLimit(args[0], args[1], "accountRequests", args[2]),
  "mcp-token-requests": (...args: LimitArguments) =>
    saveMcpAdmissionLimit(args[0], args[1], "tokenRequests", args[2]),
  "mcp-site-creations": (...args: LimitArguments) =>
    saveMcpAdmissionLimit(args[0], args[1], "siteCreations", args[2]),
  "mcp-active-operations": (...args: LimitArguments) =>
    saveMcpAdmissionLimit(args[0], args[1], "activeOperations", args[2]),
  "upload-file-bytes": (...args: LimitArguments) =>
    saveUploadLimit(args[0], args[1], "fileBytes", args[2]),
  "upload-batch-bytes": (...args: LimitArguments) =>
    saveUploadLimit(args[0], args[1], "batchBytes", args[2]),
  "upload-files-per-batch": (...args: LimitArguments) =>
    saveUploadLimit(args[0], args[1], "batchFiles", args[2]),
  "upload-processing-seconds": (...args: LimitArguments) =>
    saveUploadLimit(args[0], args[1], "processingSeconds", args[2]),
  "draft-lease-seconds": (...args: LimitArguments) =>
    saveUploadLimit(args[0], args[1], "draftLeaseSeconds", args[2]),
  "redirects-per-site": (...args: LimitArguments) =>
    saveUploadLimit(args[0], args[1], "redirects", args[2]),
};
type LimitArguments = Parameters<typeof savePanelSessionLimit>;

export function changeAdminLimit(
  database: ReturnType<typeof createLocalDataSource>,
  actor: Parameters<typeof lockActiveAdmin>[1],
  command: AdminLimit,
) {
  return database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
    const { accountId, resource, value, reason } = command;
    if (accountId) {
      if (resource === "site-slots" || resource === "account-storage-bytes") {
        if (!(await existsVerifiedOwner(manager, accountId)))
          return "not-found";
        await lockAccountCapacity(manager, accountId);
      }
      if (!(await lockVerifiedOwnerForSuspension(manager, accountId)))
        return "not-found";
    }
    await saveLimit[resource](manager, accountId, value);
    await recordAdminAudit(manager, {
      actor: actor.adminId,
      action: `limit.${resource}`,
      outcome: "succeeded",
      occurredAt: new Date(),
      details: {
        ...(accountId && { accountId }),
        scope: accountId ? "account" : "platform",
        reason,
        next: value === null ? "inherit" : String(value),
      },
    });
    return "changed";
  });
}
