import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import path from "node:path";
import { DataSource, EntityManager } from "typeorm";
import { database } from "./database";

type FileRow = {
  id: string;
  path: string;
  size: string;
  sha256: string;
  ready: boolean;
};
type ManifestFile = {
  fileId: string;
  path: string;
  size: number;
  sha256: string;
};
const id = /^[1-9][0-9]{0,18}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const digest = /^[a-f0-9]{64}$/;
// JSON can encode each UTF-16 path unit in six ASCII bytes; the remaining
// fields, punctuation and separators fit within 256 bytes per entry.
const maxManifestBytes = 2 + 1000 * (1024 * 6 + 256);

function validId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    id.test(value) &&
    BigInt(value) <= 9223372036854775807n
  );
}
function manifestFor(files: FileRow[]): ManifestFile[] {
  if (!files.length || files.length > 1000)
    throw new Error("Invalid upload files");
  const ids = new Set<string>();
  const paths = new Set<string>();
  return files.map((f) => {
    const size = Number(f.size);
    if (
      !validId(f.id) ||
      ids.has(f.id) ||
      typeof f.path !== "string" ||
      f.path.length > 1024 ||
      /[\\\x00-\x1f\x7f]/.test(f.path) ||
      f.path
        .split("/")
        .some((part) => !part || part === "." || part === "..") ||
      paths.has(f.path) ||
      !/^(0|[1-9][0-9]*)$/.test(f.size) ||
      !Number.isSafeInteger(size) ||
      size > 536870912 ||
      !digest.test(f.sha256) ||
      !f.ready
    )
      throw new Error("Invalid upload file metadata");
    ids.add(f.id);
    paths.add(f.path);
    return { fileId: f.id, path: f.path, size, sha256: f.sha256 };
  });
}
async function directory(filename: string): Promise<void> {
  const stat = await lstat(filename);
  if (!stat.isDirectory() || (stat.mode & 0o077) !== 0)
    throw new Error("Unsafe directory");
}
async function bytes(
  filename: string,
  size: number,
  sha256: string,
): Promise<void> {
  const file = await open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || (stat.mode & 0o077) !== 0 || stat.size !== size)
      throw new Error("Invalid file");
    const hash = createHash("sha256");
    let count = 0;
    for await (const chunk of file.createReadStream({ autoClose: false })) {
      count += chunk.length;
      if (count > size) throw new Error("File size mismatch");
      hash.update(chunk);
    }
    if (count !== size || hash.digest("hex") !== sha256)
      throw new Error("File digest mismatch");
  } finally {
    await file.close();
  }
}
function sameManifest(value: unknown, expected: ManifestFile[]): boolean {
  if (!Array.isArray(value) || value.length !== expected.length) return false;
  const seen = new Set<string>();
  return value.every((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      Object.keys(item).sort().join(",") !== "fileId,path,sha256,size" ||
      seen.has(item.fileId)
    )
      return false;
    seen.add(item.fileId);
    return expected.some(
      (f) =>
        f.fileId === item.fileId &&
        f.path === item.path &&
        f.size === item.size &&
        f.sha256 === item.sha256,
    );
  });
}

// The restored database and both trees must be private and immutable during this check.
export async function verifyRestoredUploads(
  db: DataSource,
  quarantine: string,
  content: string,
): Promise<void> {
  await directory(quarantine);
  await directory(content);
  await db.transaction("REPEATABLE READ", async (manager) => {
    await manager.query("SET TRANSACTION READ ONLY");
    await verifyReferences(manager, quarantine, content);
  });
}
async function verifyReferences(
  db: EntityManager,
  quarantine: string,
  content: string,
): Promise<void> {
  const uploads = await db.query(
    "SELECT u.id::text AS upload_id,o.id::text AS operation_id,o.state AS operation_state,j.id::text AS job_id,j.state AS job_state,j.lease_token::text,j.lease_expires_at,isfinite(j.lease_expires_at) AS lease_finite,a.id::text AS artifact_id FROM upload_sessions u LEFT JOIN upload_operations o ON o.upload_id=u.id LEFT JOIN upload_jobs j ON j.operation_id=o.id LEFT JOIN sealed_artifacts a ON a.operation_id=o.id WHERE u.state='Accepted' ORDER BY u.id",
  );
  for (const upload of uploads) {
    if (
      !validId(upload.upload_id) ||
      !validId(upload.operation_id) ||
      !validId(upload.job_id)
    )
      throw new Error("Missing upload links");
    const active =
      upload.operation_state === "Pending" && upload.job_state === "Pending";
    const scanning =
      upload.operation_state === "Scanning" &&
      upload.job_state === "Processing";
    const complete =
      upload.operation_state === "Ready" && upload.job_state === "Complete";
    const failed =
      upload.operation_state === "Failed" && upload.job_state === "Failed";
    if (
      (!active && !scanning && !complete && !failed) ||
      (scanning
        ? !uuid.test(upload.lease_token ?? "") ||
          !upload.lease_expires_at ||
          upload.lease_finite !== true
        : upload.lease_token !== null || upload.lease_expires_at !== null) ||
      (complete ? !validId(upload.artifact_id) : upload.artifact_id !== null)
    )
      throw new Error("Invalid upload state");
    if (active || scanning) {
      const files: FileRow[] = await db.query(
        "SELECT id::text,path,size::text,sha256,ready FROM upload_files WHERE upload_id=$1 ORDER BY path",
        [upload.upload_id],
      );
      const manifest = manifestFor(files);
      for (const file of manifest)
        await bytes(
          path.join(quarantine, `${upload.upload_id}-${file.fileId}`),
          file.size,
          file.sha256,
        );
    }
  }
  const artifacts = await db.query(
    "SELECT a.id::text,a.storage_key,a.manifest,o.upload_id::text,u.state AS upload_state,o.state AS operation_state,j.state AS job_state FROM sealed_artifacts a LEFT JOIN upload_operations o ON o.id=a.operation_id LEFT JOIN upload_sessions u ON u.id=o.upload_id LEFT JOIN upload_jobs j ON j.operation_id=o.id ORDER BY a.id",
  );
  for (const artifact of artifacts) {
    if (
      !validId(artifact.id) ||
      !validId(artifact.upload_id) ||
      !uuid.test(artifact.storage_key) ||
      artifact.upload_state !== "Accepted" ||
      artifact.operation_state !== "Ready" ||
      artifact.job_state !== "Complete"
    )
      throw new Error("Invalid artifact links");
    const expected = manifestFor(
      await db.query(
        "SELECT id::text,path,size::text,sha256,ready FROM upload_files WHERE upload_id=$1 ORDER BY path",
        [artifact.upload_id],
      ),
    );
    if (!sameManifest(artifact.manifest, expected))
      throw new Error("Database manifest mismatch");
    const dir = path.join(content, artifact.storage_key);
    await directory(dir);
    const manifestPath = path.join(dir, "manifest.json");
    const manifestFile = await open(
      manifestPath,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    let disk: unknown;
    try {
      const stat = await manifestFile.stat();
      if (
        !stat.isFile() ||
        (stat.mode & 0o077) !== 0 ||
        stat.size > maxManifestBytes
      )
        throw new Error("Invalid manifest file");
      const buffer = Buffer.alloc(maxManifestBytes + 1);
      let count = 0;
      while (count < buffer.length) {
        const result = await manifestFile.read(
          buffer,
          count,
          buffer.length - count,
          null,
        );
        if (!result.bytesRead) break;
        count += result.bytesRead;
      }
      if (count > maxManifestBytes) throw new Error("Invalid manifest file");
      disk = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(
          buffer.subarray(0, count),
        ),
      );
    } finally {
      await manifestFile.close();
    }
    if (!sameManifest(disk, expected))
      throw new Error("Disk manifest mismatch");
    for (const file of expected)
      await bytes(path.join(dir, file.fileId), file.size, file.sha256);
  }
}
async function main() {
  if (process.argv.length !== 4 || !process.env.DATABASE_URL)
    throw new Error("Invalid arguments");
  const db = database();
  await db.initialize();
  try {
    await verifyRestoredUploads(db, process.argv[2], process.argv[3]);
    console.log("Restored upload references verified");
  } finally {
    await db.destroy();
  }
}
if (require.main === module)
  main().catch(() => {
    console.error("Restored upload reference verification failed");
    process.exitCode = 1;
  });
