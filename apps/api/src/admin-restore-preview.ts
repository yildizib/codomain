import {
  adminRestorePreviewSchema,
  type AdminAction,
} from "@codomain/contracts/admin";
import { readScopedRestorePreview } from "@codomain/operations/composition";
import { serializeAdminAction } from "./admin-actions.js";

type PreviewStore = Parameters<typeof readScopedRestorePreview>[0];

export async function findAdminRestorePreview(
  redis: PreviewStore,
  digest: string,
) {
  const stored = await readScopedRestorePreview(redis, digest);
  if (!stored) return undefined;
  const preview = adminRestorePreviewSchema.parse(JSON.parse(stored));
  if (
    preview.previewSha256 !== digest ||
    Date.parse(preview.expiresAt) <= Date.now()
  )
    return undefined;
  return preview;
}

export async function findMatchingAdminRestorePreview(
  redis: PreviewStore,
  command: Extract<AdminAction, { kind: "scoped-restore" }>,
) {
  const preview = await findAdminRestorePreview(redis, command.previewSha256);
  if (
    preview &&
    serializeAdminAction({
      ...command,
      target: preview.target,
      backupManifestSha256: preview.backupManifestSha256,
      previewSha256: preview.previewSha256,
    }) === serializeAdminAction(command)
  )
    return preview;
}
