import { createHash } from "node:crypto";
import type { EntityManager } from "typeorm";
import { createEmptySiteDraft, deleteSiteDraft } from "./site-draft.js";
import { fileReferences } from "./upload-schema.js";

export async function readDraftSnapshot(
  manager: EntityManager,
  draft: { siteId: string; accountId: string; snapshotId: string },
  settings: Record<string, unknown>,
) {
  const files = manager.getRepository(fileReferences);
  const entries = await files.find({ where: draft, order: { path: "ASC" } });
  if (!entries.some(({ path }) => path === "index.html")) return undefined;

  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        entries.map(({ path, blobId }) => [path, blobId]),
        settings,
      ]),
    )
    .digest("hex");

  return {
    fingerprint,
    async promote(versionId: string, now: Date) {
      await files.update(draft, { snapshotId: versionId });
      await deleteSiteDraft(manager, draft.siteId);
      const draftId = await createEmptySiteDraft(
        manager,
        draft.siteId,
        now,
        settings,
      );
      await files.insert(
        entries.map((entry) => ({ ...entry, snapshotId: draftId })),
      );
      return draftId;
    },
  };
}
