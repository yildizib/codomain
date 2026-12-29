import { createHash } from "node:crypto";
import { In, type EntityManager } from "typeorm";
import { createEmptySiteDraft, deleteSiteDraft } from "./site-draft.js";
import type { PrivateUploadFiles } from "./private-upload-files.js";
import {
  fileReferences,
  uploadBlobPins,
  verifiedBlobs,
} from "./upload-schema.js";

async function readSnapshotManifest(
  manager: EntityManager,
  scope: {
    accountId: string;
    siteId: string;
    snapshotId: string;
  },
) {
  const references = await manager.getRepository(fileReferences).findBy(scope);
  if (!references.length) return [];
  const blobs = await manager.getRepository(verifiedBlobs).findBy({
    accountId: scope.accountId,
    id: In([...new Set(references.map(({ blobId }) => blobId))]),
  });
  const verified = new Map(blobs.map((blob) => [blob.id, blob]));
  return references.map(({ path, blobId }) => ({
    path,
    blob: verified.get(blobId),
  }));
}

export async function readStaticSnapshot(
  manager: EntityManager,
  scope: Parameters<typeof readSnapshotManifest>[1],
  storage: Pick<PrivateUploadFiles, "readVerified">,
  signal: AbortSignal,
) {
  return {
    files: (await readSnapshotManifest(manager, scope)).map(
      ({ path, blob }) => {
        if (!blob)
          throw new Error(
            "Referenced verified snapshot bytes are unavailable.",
          );
        return { path, sha256: blob.sha256 };
      },
    ),
    read: async (sha256: string) =>
      (await storage.readVerified(scope.accountId, sha256, signal)).toString(
        "utf8",
      ),
  };
}
export async function verifySnapshotAvailability(
  manager: EntityManager,
  scope: Parameters<typeof readSnapshotManifest>[1],
  storage: Pick<PrivateUploadFiles, "hasVerified">,
) {
  const entries = await readSnapshotManifest(manager, scope);
  if (!entries.some(({ path }) => path === "index.html")) return false;
  const checked = new Set<string>();
  for (const { blob } of entries) {
    if (!blob) return false;
    if (checked.has(blob.sha256)) continue;
    if (!(await storage.hasVerified(scope.accountId, blob.sha256, blob.size)))
      return false;
    checked.add(blob.sha256);
  }
  return true;
}

export async function releaseSnapshotFiles(
  manager: EntityManager,
  owner: { accountId: string; siteId: string },
  snapshotIds: string[],
) {
  const files = manager.getRepository(fileReferences);
  const selection = { ...owner, snapshotId: In(snapshotIds) };
  const references = await files.findBy(selection);
  await files.delete(selection);
  await discardUnusedBlobs(
    manager,
    owner.accountId,
    references.map(({ blobId }) => blobId),
  );
}

// Unregistered blobs become eligible for the orphan file sweep.
export async function discardUnusedBlobs(
  manager: EntityManager,
  accountId: string,
  candidates: string[],
) {
  const blobIds = [...new Set(candidates)];
  if (!blobIds.length) return;
  const retained = await manager.getRepository(fileReferences).findBy({
    accountId,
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
      .delete({ accountId, id: In(orphaned) });
}

export async function releaseSiteSnapshotFiles(
  manager: EntityManager,
  owner: { accountId: string; siteId: string },
) {
  const references = await manager.getRepository(fileReferences).find({
    where: { siteId: owner.siteId },
    select: { snapshotId: true, path: true, accountId: true },
  });
  if (references.some(({ accountId }) => accountId !== owner.accountId)) {
    throw new Error(
      "A restored site's file references have inconsistent ownership.",
    );
  }
  const snapshots = [
    ...new Set(references.map(({ snapshotId }) => snapshotId)),
  ];
  if (snapshots.length) await releaseSnapshotFiles(manager, owner, snapshots);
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
