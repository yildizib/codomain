import { createHash } from "node:crypto";
import { In, type EntityManager } from "typeorm";
import { draftLeases } from "./draft-lease-schema.js";
import type { PrivateUploadFiles } from "./private-upload-files.js";
import {
  fileReferences,
  uploadSessions,
  verifiedBlobs,
} from "./upload-schema.js";

type RecoveryStorage = Pick<
  PrivateUploadFiles,
  "streamVerified" | "verifiedAccountIds" | "verifiedHashes" | "discardVerified"
>;

export async function verifyRestoredContent(
  manager: EntityManager,
  files: RecoveryStorage,
  assertSnapshot: (reference: {
    accountId: string;
    siteId: string;
    snapshotId: string;
  }) => Promise<void>,
) {
  const available = new Map<string, Set<string>>();
  for (const accountId of await files.verifiedAccountIds({ strict: true })) {
    available.set(
      accountId,
      new Set(await files.verifiedHashes(accountId, { strict: true })),
    );
  }
  const references = await manager.getRepository(fileReferences).find();
  const blobs = manager.getRepository(verifiedBlobs);
  const stored = await blobs.find();
  const byId = new Map(stored.map((blob) => [blob.id, blob]));
  const inUse = new Set<string>();
  const snapshots = new Set<string>();
  for (const reference of references) {
    const { accountId, siteId, snapshotId, blobId } = reference;
    if (byId.get(blobId)?.accountId !== accountId) {
      throw new Error(
        "A restored file reference has no verified blob for its owner.",
      );
    }
    const key = `${accountId}:${siteId}:${snapshotId}`;
    if (!snapshots.has(key)) {
      await assertSnapshot(reference);
      snapshots.add(key);
    }
    inUse.add(blobId);
  }

  const retained = new Map<string, Set<string>>();
  const obsolete: string[] = [];
  for (const { id, accountId, sha256, size } of stored) {
    if (!inUse.has(id)) {
      obsolete.push(id);
      continue;
    }
    if (!available.get(accountId)?.has(sha256)) {
      throw new Error("A restored file is missing from verified storage.");
    }
    const hash = createHash("sha256");
    let bytes = 0;
    for await (const chunk of files.streamVerified(accountId, sha256)) {
      bytes += chunk.length;
      hash.update(chunk);
    }
    if (bytes !== size || hash.digest("hex") !== sha256) {
      throw new Error(
        "Restored content does not match its verified digest and length.",
      );
    }
    const hashes = retained.get(accountId) ?? new Set<string>();
    hashes.add(sha256);
    retained.set(accountId, hashes);
  }

  await manager.deleteAll(uploadSessions);
  await manager.deleteAll(draftLeases);
  for (let start = 0; start < obsolete.length; start += 1000) {
    await blobs.delete({ id: In(obsolete.slice(start, start + 1000)) });
  }
  return retained;
}

export async function removeUnreferencedRestoredFiles(
  files: RecoveryStorage,
  retained: ReadonlyMap<string, ReadonlySet<string>>,
) {
  for (const accountId of await files.verifiedAccountIds({ strict: true })) {
    const hashes = retained.get(accountId);
    for (const sha256 of await files.verifiedHashes(accountId, {
      strict: true,
    })) {
      if (!hashes?.has(sha256)) await files.discardVerified(accountId, sha256);
    }
  }
}
