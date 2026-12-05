import { observeReplay } from "./activity";
import { createHash } from "crypto";
import { DataSource, EntityManager } from "typeorm";

export type UploadAuth = { credentialId: string; tokenHash: string };
export type UploadFile = { path: string; size: number; sha256: string };
export type UploadStart = {
  siteId: string;
  requestKey: string;
  files: UploadFile[];
};
export type UploadErrorCode =
  | "invalid"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "incomplete";
export class UploadError extends Error {
  constructor(public readonly code: UploadErrorCode) {
    super(code);
  }
}
const idPattern = /^[1-9][0-9]{0,18}$/;
function validId(id: unknown): id is string {
  return (
    typeof id === "string" &&
    idPattern.test(id) &&
    BigInt(id) <= 9223372036854775807n
  );
}
function canonical(input: UploadStart): UploadFile[] {
  if (
    !input ||
    !validId(input.siteId) ||
    typeof input.requestKey !== "string" ||
    !/^[A-Za-z0-9._:-]{1,128}$/.test(input.requestKey) ||
    !Array.isArray(input.files) ||
    input.files.length < 1 ||
    input.files.length > 1000
  )
    throw new UploadError("invalid");
  const files = input.files
    .map((file) => {
      if (
        !file ||
        typeof file.path !== "string" ||
        file.path.length > 1024 ||
        /[\\\\\x00-\x1f\x7f]/.test(file.path) ||
        file.path
          .split("/")
          .some((part) => !part || part === "." || part === "..") ||
        !Number.isSafeInteger(file.size) ||
        file.size < 0 ||
        file.size > 536870912 ||
        typeof file.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(file.sha256)
      )
        throw new UploadError("invalid");
      return { path: file.path, size: file.size, sha256: file.sha256 };
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (files.some((f, i) => i > 0 && f.path === files[i - 1].path))
    throw new UploadError("invalid");
  return files;
}
async function authorize(
  manager: EntityManager,
  auth: UploadAuth,
): Promise<string> {
  if (
    !auth ||
    !validId(auth.credentialId) ||
    typeof auth.tokenHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(auth.tokenHash)
  )
    throw new UploadError("forbidden");
  const [owner] = await manager.query(
    "SELECT account_id FROM mcp_credentials WHERE id::text=$1",
    [auth.credentialId],
  );
  if (!owner) throw new UploadError("forbidden");
  const [account] = await manager.query(
    "SELECT id FROM accounts WHERE id=$1 AND status='Active' AND verified_at IS NOT NULL FOR UPDATE",
    [owner.account_id],
  );
  if (!account) throw new UploadError("forbidden");
  const [credential] = await manager.query(
    "SELECT id FROM mcp_credentials WHERE id::text=$1 AND account_id=$2 AND token_hash=$3 AND state='Active' FOR UPDATE",
    [auth.credentialId, account.id, auth.tokenHash],
  );
  if (!credential) throw new UploadError("forbidden");
  return account.id;
}
async function ownedUpload(
  manager: EntityManager,
  accountId: string,
  uploadId: string,
) {
  if (!validId(uploadId)) throw new UploadError("invalid");
  const [upload] = await manager.query(
    "SELECT u.* FROM upload_sessions u JOIN sites s ON s.id=u.site_id AND s.account_id=u.account_id WHERE u.id::text=$1 AND u.account_id=$2 FOR UPDATE OF u",
    [uploadId, accountId],
  );
  if (!upload) throw new UploadError("not_found");
  return upload;
}
export async function startUpload(
  db: DataSource,
  auth: UploadAuth,
  input: UploadStart,
): Promise<{
  uploadId: string;
  files: { fileId: string; path: string }[];
  operationId?: string;
}> {
  const files = canonical(input);
  const hash = createHash("sha256")
    .update(JSON.stringify({ siteId: input.siteId, files }))
    .digest("hex");
  return db.transaction(async (manager) => {
    const accountId = await authorize(manager, auth);
    const [site] = await manager.query(
      "SELECT id FROM sites WHERE id::text=$1 AND account_id=$2",
      [input.siteId, accountId],
    );
    if (!site) throw new UploadError("forbidden");
    let [upload] = await manager.query(
      "SELECT id,manifest_hash FROM upload_sessions WHERE account_id=$1 AND request_key=$2 FOR UPDATE",
      [accountId, input.requestKey],
    );
    if (upload && upload.manifest_hash !== hash)
      throw new UploadError("conflict");
    if (upload)
      await observeReplay(
        manager,
        accountId,
        auth.credentialId,
        "mcp",
        "upload_start",
        "upload",
        String(upload.id),
      );
    if (!upload) {
      [upload] = await manager.query(
        "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,$3,$4,'Open') RETURNING id",
        [accountId, site.id, input.requestKey, hash],
      );
      for (const file of files)
        await manager.query(
          "INSERT INTO upload_files(upload_id,path,size,sha256) VALUES ($1,$2,$3,$4)",
          [upload.id, file.path, file.size, file.sha256],
        );
      await manager.query(
        "INSERT INTO upload_history(upload_id,previous_state,new_state,actor,source) VALUES ($1,NULL,'Open','customer','mcp')",
        [upload.id],
      );
    }
    const rows = await manager.query(
      "SELECT id,path FROM upload_files WHERE upload_id=$1 ORDER BY path",
      [upload.id],
    );
    const [operation] = await manager.query(
      "SELECT id FROM upload_operations WHERE upload_id=$1",
      [upload.id],
    );
    return {
      uploadId: upload.id,
      files: rows.map((row: { id: string; path: string }) => ({
        fileId: row.id,
        path: row.path,
      })),
      ...(operation ? { operationId: operation.id } : {}),
    };
  });
}
export async function getUploadSlot(
  db: DataSource,
  auth: UploadAuth,
  uploadId: string,
  fileId: string,
): Promise<{ size: number; sha256: string }> {
  if (!validId(fileId)) throw new UploadError("invalid");
  return db.transaction(async (manager) => {
    const account = await authorize(manager, auth);
    const upload = await ownedUpload(manager, account, uploadId);
    const [file] = await manager.query(
      "SELECT size,sha256 FROM upload_files WHERE id::text=$1 AND upload_id=$2",
      [fileId, upload.id],
    );
    if (!file) throw new UploadError("not_found");
    return { size: Number(file.size), sha256: file.sha256 };
  });
}
export async function markUploadSlotReady(
  db: DataSource,
  auth: UploadAuth,
  uploadId: string,
  fileId: string,
): Promise<void> {
  if (!validId(fileId)) throw new UploadError("invalid");
  await db.transaction(async (manager) => {
    const account = await authorize(manager, auth);
    const upload = await ownedUpload(manager, account, uploadId);
    const rows = await manager.query(
      "WITH changed AS (UPDATE upload_files SET ready=true WHERE id::text=$1 AND upload_id=$2 RETURNING id) SELECT id FROM changed",
      [fileId, upload.id],
    );
    if (!rows.length) throw new UploadError("not_found");
  });
}
export async function finalizeUpload(
  db: DataSource,
  auth: UploadAuth,
  uploadId: string,
): Promise<{ operationId: string }> {
  return db.transaction(async (manager) => {
    const account = await authorize(manager, auth);
    const upload = await ownedUpload(manager, account, uploadId);
    const [existing] = await manager.query(
      "SELECT id FROM upload_operations WHERE upload_id=$1",
      [upload.id],
    );
    if (existing) {
      await observeReplay(
        manager,
        account,
        auth.credentialId,
        "mcp",
        "upload_finalize",
        "operation",
        String(existing.id),
      );
      return { operationId: existing.id };
    }
    const [unready] = await manager.query(
      "SELECT 1 FROM upload_files WHERE upload_id=$1 AND NOT ready LIMIT 1",
      [upload.id],
    );
    if (unready) throw new UploadError("incomplete");
    const [operation] = await manager.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Pending') RETURNING id",
      [upload.id],
    );
    await manager.query(
      "INSERT INTO upload_jobs(operation_id,state) VALUES ($1,'Pending')",
      [operation.id],
    );
    await manager.query(
      "UPDATE upload_sessions SET state='Accepted' WHERE id=$1",
      [upload.id],
    );
    await manager.query(
      "INSERT INTO upload_history(upload_id,previous_state,new_state,actor,source) VALUES ($1,'Open','Accepted','customer','mcp')",
      [upload.id],
    );
    return { operationId: operation.id };
  });
}
