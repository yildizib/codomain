import { In, type EntityManager } from "typeorm";
import { measureStorageGrowth } from "../domain/storage-growth.js";
import type { ManifestFile } from "../domain/upload-manifest.js";
import { fileReferences, verifiedBlobs } from "./upload-schema.js";

export async function quoteUploadStorage(
  manager: EntityManager,
  scope: { accountId: string; siteId: string; draftId: string },
  files: ManifestFile[],
) {
  const { accountId, siteId, draftId } = scope;
  const { entries, references, hashes, accountUsed, siteUsed } =
    await readRetainedStorage(manager, accountId, siteId);
  const draft = entries.filter(({ snapshotId }) => snapshotId === draftId);
  const replaced = new Map(
    draft.map(({ path, blobId }) => {
      const hash = hashes.get(blobId);
      if (!hash) throw new Error("Draft references an unavailable blob.");
      return [path, hash] as const;
    }),
  );
  const growth = measureStorageGrowth(files, replaced, references);
  const afterCount = new Set([...draft, ...files].map(({ path }) => path)).size;
  return {
    growth,
    accountUsed,
    siteUsed,
    beforeCount: draft.length,
    afterCount,
  };
}

export async function readRetainedStorageUsage(
  manager: EntityManager,
  accountId: string,
  siteId: string | null,
) {
  const { accountUsed, siteUsed } = await readRetainedStorage(
    manager,
    accountId,
    siteId,
  );
  return siteId ? siteUsed : accountUsed;
}

async function readRetainedStorage(
  manager: EntityManager,
  accountId: string,
  siteId: string | null,
) {
  const entries = await manager
    .getRepository(fileReferences)
    .findBy({ accountId });
  const referenceCounts = new Map<string, { account: number; site: number }>();
  for (const entry of entries) {
    const counts = referenceCounts.get(entry.blobId) ?? { account: 0, site: 0 };
    counts.account++;
    if (entry.siteId === siteId) counts.site++;
    referenceCounts.set(entry.blobId, counts);
  }
  const stored = await manager.getRepository(verifiedBlobs).findBy({
    accountId,
    id: In([...referenceCounts.keys()]),
  });
  if (stored.length !== referenceCounts.size)
    throw new Error("Account file references contain an unavailable blob.");
  const references = new Map<
    string,
    { size: number; account: number; site: number }
  >();
  const hashes = new Map<string, string>();
  let accountUsed = 0;
  let siteUsed = 0;
  for (const blob of stored) {
    const counts = referenceCounts.get(blob.id);
    if (!counts)
      throw new Error("Blob does not belong to the quoted reference set.");
    references.set(blob.sha256, { size: blob.size, ...counts });
    hashes.set(blob.id, blob.sha256);
    accountUsed += blob.size;
    if (counts.site) siteUsed += blob.size;
  }
  return { entries, references, hashes, accountUsed, siteUsed };
}
