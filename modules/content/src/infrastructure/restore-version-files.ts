import { randomUUID } from "node:crypto";
import { In, type EntityManager } from "typeorm";
import { discardUnusedBlobs } from "./draft-snapshot.js";
import type { PrivateUploadFiles } from "./private-upload-files.js";
import { fileReferences, verifiedBlobs } from "./upload-schema.js";

export async function replaceScopedVersionFiles(
  manager: EntityManager,
  target: { accountId: string; siteId: string; snapshotId: string },
  archived: readonly { path: string; sha256: string; size: number }[],
  files: Pick<PrivateUploadFiles, "installVerified" | "hasVerified">,
  stagedId: string,
) {
  const refs = manager.getRepository(fileReferences);
  const current = await refs.findBy({ snapshotId: target.snapshotId });
  if (
    current.some(
      ({ siteId, accountId }) =>
        siteId !== target.siteId || accountId !== target.accountId,
    )
  ) {
    throw new Error("The selected snapshot has conflicting file ownership.");
  }
  const blobs = manager.getRepository(verifiedBlobs);
  const needed = new Map(archived.map((file) => [file.sha256, file]));
  const existing = new Map(
    (
      await blobs.findBy({
        accountId: target.accountId,
        sha256: In([...needed.keys()]),
      })
    ).map((blob) => [blob.sha256, blob]),
  );
  for (const { sha256, size } of needed.values()) {
    const previous = existing.get(sha256);
    if (previous && previous.size !== size)
      throw new Error("The restored file conflicts with an owned blob.");
    await files.installVerified(stagedId, target.accountId, sha256);
    if (!(await files.hasVerified(target.accountId, sha256, size))) {
      throw new Error("The restored file is unavailable in verified storage.");
    }
    if (!previous) {
      const blob = {
        id: randomUUID(),
        accountId: target.accountId,
        sha256,
        size,
      };
      await blobs.insert(blob);
      existing.set(sha256, blob);
    }
  }
  await refs.delete(target);
  if (archived.length) {
    await refs.insert(
      archived.map(({ path, sha256 }) => {
        const blob = existing.get(sha256);
        if (!blob) throw new Error("The restored file has no owned blob.");
        return { ...target, path, blobId: blob.id };
      }),
    );
  }
  await discardUnusedBlobs(
    manager,
    target.accountId,
    current.map(({ blobId }) => blobId),
  );
}
