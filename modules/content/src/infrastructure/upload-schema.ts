import { EntitySchema, In, type EntityManager } from "typeorm";
import {
  uploadDefaults,
  type ManifestFile,
} from "../domain/upload-manifest.js";

export interface VerifiedBlobRow {
  id: string;
  accountId: string;
  sha256: string;
  size: number;
}

export const verifiedBlobs = new EntitySchema<VerifiedBlobRow>({
  name: "VerifiedBlob",
  tableName: "content_verified_blob",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    sha256: { type: "varchar", length: 64 },
    size: { type: "integer" },
  },
  uniques: [{ columns: ["accountId", "sha256"] }],
});

export async function deleteOwnerBlobRecords(
  manager: EntityManager,
  accountId: string,
) {
  await manager.getRepository(verifiedBlobs).delete({ accountId });
}

export interface FileReferenceRow {
  snapshotId: string;
  path: string;
  blobId: string;
  siteId: string;
  accountId: string;
}

export const fileReferences = new EntitySchema<FileReferenceRow>({
  name: "FileReference",
  tableName: "content_file_reference",
  columns: {
    snapshotId: { name: "snapshot_id", type: "uuid", primary: true },
    path: { type: "varchar", length: 1024, primary: true },
    blobId: { name: "blob_id", type: "uuid" },
    siteId: { name: "site_id", type: "uuid" },
    accountId: { name: "account_id", type: "uuid" },
  },
  indices: [{ columns: ["accountId", "siteId"] }, { columns: ["blobId"] }],
});

export async function readDraftFile(
  manager: EntityManager,
  draft: { accountId: string; siteId: string; snapshotId: string },
  paths: string[],
) {
  const references = await manager.getRepository(fileReferences).findBy({
    ...draft,
    path: In(paths),
  });
  const reference = paths
    .map((path) => references.find((file) => file.path === path))
    .find((file) => file !== undefined);
  if (!reference) return undefined;
  const blob = await manager.getRepository(verifiedBlobs).findOneBy({
    accountId: draft.accountId,
    id: reference.blobId,
  });
  return blob ? { path: reference.path, sha256: blob.sha256 } : undefined;
}
export async function listSnapshotPaths(
  manager: EntityManager,
  snapshot: { accountId: string; siteId: string; snapshotId: string },
) {
  const references = await manager.getRepository(fileReferences).find({
    where: snapshot,
    select: { path: true },
  });
  return new Set(references.map(({ path }) => path));
}

export async function readExportSnapshotFiles(
  manager: EntityManager,
  snapshot: { accountId: string; siteId: string; snapshotId: string },
) {
  const files = await manager.getRepository(fileReferences).find({
    where: snapshot,
    select: { path: true, blobId: true },
    order: { path: "ASC" },
  });
  if (files.length === 0) return [];
  const blobs = await manager.getRepository(verifiedBlobs).find({
    where: {
      accountId: snapshot.accountId,
      id: In([...new Set(files.map(({ blobId }) => blobId))]),
    },
    select: { id: true, sha256: true, size: true },
  });
  const byId = new Map(blobs.map((blob) => [blob.id, blob]));
  return files.map(({ path, blobId }) => {
    const blob = byId.get(blobId);
    if (!blob)
      throw new Error("Export snapshot references an unavailable object.");
    return { path, sha256: blob.sha256, size: blob.size };
  });
}

export interface UploadSessionRow {
  id: string;
  accountId: string;
  siteId: string;
  draftId: string;
  revision: number;
  leaseId: string;
  workSessionId: string;
  tokenId: string;
  files: ManifestFile[];
  missing: ManifestFile[];
  accountReserved: number;
  siteReserved: number;
  accountLimit: number;
  siteLimit: number | null;
  expiresAt: Date;
  processingUntil: Date | null;
  processingSeconds?: number;
}

export const uploadSessions = new EntitySchema<UploadSessionRow>({
  name: "UploadSession",
  tableName: "content_upload_session",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    siteId: { name: "site_id", type: "uuid" },
    draftId: { name: "draft_id", type: "uuid" },
    revision: { type: "integer" },
    leaseId: { name: "lease_id", type: "uuid" },
    workSessionId: { name: "work_session_id", type: "uuid" },
    tokenId: { name: "token_id", type: "uuid" },
    files: { type: "jsonb" },
    missing: { type: "jsonb" },
    accountReserved: { name: "account_reserved", type: "integer" },
    siteReserved: { name: "site_reserved", type: "integer" },
    accountLimit: {
      name: "account_limit",
      type: "bigint",
      transformer: { to: Number, from: Number },
    },
    siteLimit: {
      name: "site_limit",
      type: "bigint",
      nullable: true,
      transformer: {
        to: (value: number | null) => value,
        from: (value: string | null) => (value === null ? null : Number(value)),
      },
    },
    expiresAt: { name: "expires_at", type: "timestamptz" },
    processingSeconds: {
      name: "processing_seconds",
      type: "integer",
      default: uploadDefaults.processingSeconds,
    },
    processingUntil: {
      name: "processing_until",
      type: "timestamptz",
      nullable: true,
    },
  },
  indices: [
    { columns: ["accountId", "expiresAt"] },
    { columns: ["expiresAt"] },
  ],
});

export const uploadBlobPins = new EntitySchema<{
  uploadId: string;
  blobId: string;
}>({
  name: "UploadBlobPin",
  tableName: "content_upload_blob_pin",
  columns: {
    uploadId: { name: "upload_id", type: "uuid", primary: true },
    blobId: { name: "blob_id", type: "uuid", primary: true },
  },
  indices: [{ columns: ["blobId"] }],
});
