import {
  serializeScopedRestoreAction,
  type AdminRestoreApplyRequest,
  type AdminRestoreStatus,
} from "@codomain/contracts/admin";
import {
  adminSessionDigest,
  lockActiveAdmin,
} from "@codomain/identity/composition";
import {
  findAdminAudit,
  hasScopedRestoreAuthorization,
  readScopedRestoreRun,
  submitScopedRestoreRequest,
  type createLocalDataSource,
} from "@codomain/operations/composition";
import { findMatchingAdminRestorePreview } from "./admin-restore-preview.js";

type Database = ReturnType<typeof createLocalDataSource>;
type RequestStore = Parameters<typeof findMatchingAdminRestorePreview>[0] &
  Parameters<typeof submitScopedRestoreRequest>[0];

// The API only forwards the request. The recovery Worker claims and consumes
// the grant, and receives the session digest instead of the session token.
export async function requestAdminRestore(
  database: Database,
  redis: RequestStore,
  {
    adminId,
    version,
    token,
  }: { adminId: string; version: number; token: string },
  input: AdminRestoreApplyRequest,
) {
  const { command, authorizationId, requestId } = input;
  if (!(await findMatchingAdminRestorePreview(redis, command)))
    return "unavailable";
  const actor = { adminId, version, sessionDigest: adminSessionDigest(token) };
  const allowed = await database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
    if (
      (await findAdminAudit(manager, requestId, adminId)) ||
      !(await hasScopedRestoreAuthorization(
        manager,
        actor,
        authorizationId,
        serializeScopedRestoreAction(command),
        new Date(),
      ))
    )
      return "unavailable";
    return "allowed";
  });
  if (allowed !== "allowed") return allowed;
  const submitted = await submitScopedRestoreRequest(
    redis,
    command.previewSha256,
    { requestId, adminId },
    JSON.stringify({ ...input, ...actor }),
  );
  return submitted ? "queued" : "unavailable";
}

export async function readAdminRestoreStatus(
  database: Database,
  redis: Parameters<typeof readScopedRestoreRun>[0],
  adminId: string,
  requestId: string,
): Promise<AdminRestoreStatus> {
  // The Worker records its outcome before it clears the live state, so reading
  // the live state first cannot miss a run that finishes in between.
  const live = await readScopedRestoreRun(redis, { requestId, adminId });
  const audit = await findAdminAudit(database.manager, requestId, adminId);
  if (audit?.outcome === "failed") return { status: "failed" };
  const backupId = audit?.details?.preRestoreBackupId;
  if (audit?.outcome === "succeeded" && backupId)
    return { status: "succeeded", backupId };
  return { status: live ?? "unknown" };
}
