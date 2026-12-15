import { createHash } from "node:crypto";
import { In, type EntityManager } from "typeorm";
import { createEmptySiteDraft, deleteSiteDraft } from "./site-draft.js";
import {
  fileReferences,
  uploadBlobPins,
  verifiedBlobs,
} from "./upload-schema.js";

export async function releaseSnapshotFiles(
  manager: EntityManager,
  owner: { accountId: string; siteId: string },
  snapshotIds: string[],
) {
  const files = manager.getRepository(fileReferences);
  const selection = { ...owner, snapshotId: In(snapshotIds) };
  const references = await files.findBy(selection);
  await files.delete(selection);
  const blobIds = [...new Set(references.map(({ blobId }) => blobId))];
  if (!blobIds.length) return;
  const retained = await files.findBy({
    accountId: owner.accountId,
    blobId: In(blobIds),
  });
  const pinned = await manager
    .getRepository(uploadBlobPins)
    .findBy({ blobId: In(blobIds) });
  const inUse = new Set([...retained, ...pinned].map(({ blobId }) => blobId));
  const orphaned = blobIds.filter((blobId) => !inUse.has(blobId));
  if (orphaned.length)
    await manager
      .getRepository(verifiedBlobs)
      .delete({ accountId: owner.accountId, id: In(orphaned) });
}

export async function readDraftSnapshot(
  manager: EntityManager,
  draft: { siteId: string; accountId: string; snapshotId: string },
  settings: object,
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
    freeze(versionId: string) {
      return files.update(draft, { snapshotId: versionId });
    },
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

export async function resetSiteDraft(
  manager: EntityManager,
  draft: { siteId: string; accountId: string; snapshotId: string },
  target: { id: string; settings: object } | undefined,
  now: Date,
) {
  const files = manager.getRepository(fileReferences);
  const entries = target
    ? await files.findBy({ ...draft, snapshotId: target.id })
    : [];
  await releaseSnapshotFiles(manager, draft, [draft.snapshotId]);
  await deleteSiteDraft(manager, draft.siteId);
  const draftId = await createEmptySiteDraft(
    manager,
    draft.siteId,
    now,
    target?.settings,
  );
  if (entries.length)
    await files.insert(
      entries.map((entry) => ({ ...entry, snapshotId: draftId })),
    );
  return draftId;
}
