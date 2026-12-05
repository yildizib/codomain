import { createHash } from "crypto";
import { DataSource, EntityManager } from "typeorm";
import { UploadAuth } from "./uploads";

export class PublicationError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}
const id = /^[1-9][0-9]{0,18}$/;
async function authorize(m: EntityManager, auth: UploadAuth) {
  const [owner] = await m.query(
    "SELECT account_id FROM mcp_credentials WHERE id::text=$1",
    [auth.credentialId],
  );
  if (!owner) throw new PublicationError("forbidden");
  const [account] = await m.query(
    "SELECT id FROM accounts WHERE id=$1 AND status='Active' AND verified_at IS NOT NULL FOR UPDATE",
    [owner.account_id],
  );
  const [credential] = account
    ? await m.query(
        "SELECT id FROM mcp_credentials WHERE id::text=$1 AND account_id=$2 AND token_hash=$3 AND state='Active' FOR UPDATE",
        [auth.credentialId, account.id, auth.tokenHash],
      )
    : [];
  if (!credential) throw new PublicationError("forbidden");
  return account.id as string;
}
async function binding(
  m: EntityManager,
  accountId: string,
  siteId: string,
  artifactId: string,
) {
  const [artifact] = await m.query(
    "SELECT sa.manifest FROM sealed_artifacts sa JOIN upload_operations o ON o.id=sa.operation_id AND o.state='Ready' JOIN upload_sessions u ON u.id=o.upload_id JOIN sites s ON s.id=u.site_id AND s.account_id=u.account_id WHERE sa.id::text=$1 AND s.id::text=$2 AND s.account_id=$3",
    [artifactId, siteId, accountId],
  );
  if (!artifact) throw new PublicationError("not_found");
  const domains = await m.query(
    "SELECT d.id::text AS id FROM domains d LEFT JOIN publications p ON p.domain_id=d.id AND p.site_id=d.site_id WHERE d.site_id::text=$1 AND d.account_id=$2 AND d.state='Active' AND (p.domain_id IS NULL OR p.state='Online') ORDER BY d.id",
    [siteId, accountId],
  );
  if (!domains.length) throw new PublicationError("no_targets");
  return {
    digest: createHash("sha256")
      .update(JSON.stringify(artifact.manifest))
      .digest("hex"),
    ids: domains.map((d: { id: string }) => d.id),
  };
}
export async function requestPublication(
  db: DataSource,
  auth: UploadAuth,
  siteId: string,
  artifactId: string,
  key: string,
) {
  if (
    !id.test(siteId) ||
    !id.test(artifactId) ||
    !/^[A-Za-z0-9._:-]{1,128}$/.test(key)
  )
    throw new PublicationError("invalid");
  return db.transaction(async (m) => {
    const accountId = await authorize(m, auth);
    const current = await binding(m, accountId, siteId, artifactId);
    const [existing] = await m.query(
      "SELECT * FROM publication_approvals WHERE account_id=$1 AND request_key=$2",
      [accountId, key],
    );
    if (existing) {
      if (
        String(existing.site_id) !== siteId ||
        String(existing.artifact_id) !== artifactId ||
        existing.artifact_digest !== current.digest ||
        JSON.stringify(existing.domain_ids) !== JSON.stringify(current.ids)
      )
        throw new PublicationError("conflict");
      return { id: String(existing.id) };
    }
    const [row] = await m.query(
      "INSERT INTO publication_approvals(account_id,site_id,artifact_id,artifact_digest,action,domain_ids,request_key,expires_at,state) VALUES ($1,$2,$3,$4,'Publish',$5::jsonb,$6,now()+interval '1 hour','Pending') RETURNING id",
      [
        accountId,
        siteId,
        artifactId,
        current.digest,
        JSON.stringify(current.ids),
        key,
      ],
    );
    return { id: String(row.id) };
  });
}
export async function applyPublication(
  db: DataSource,
  auth: UploadAuth,
  approvalId: string,
  siteId: string,
  artifactId: string,
) {
  if (![approvalId, siteId, artifactId].every((x) => id.test(x)))
    throw new PublicationError("invalid");
  return db.transaction(async (m) => {
    const accountId = await authorize(m, auth);
    const [approval] = await m.query(
      "SELECT *,expires_at>now() AS valid FROM publication_approvals WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
      [approvalId, accountId],
    );
    if (
      !approval ||
      String(approval.site_id) !== siteId ||
      String(approval.artifact_id) !== artifactId
    )
      throw new PublicationError("conflict");
    if (approval.state === "Consumed")
      return { versionId: String(approval.version_id) };
    if (approval.state !== "Approved" || !approval.valid)
      throw new PublicationError("not_approved");
    const current = await binding(m, accountId, siteId, artifactId);
    if (
      approval.artifact_digest !== current.digest ||
      JSON.stringify(approval.domain_ids) !== JSON.stringify(current.ids)
    )
      throw new PublicationError("conflict");
    const [version] = await m.query(
      "INSERT INTO site_versions(site_id,artifact_id) VALUES ($1,$2) RETURNING id",
      [siteId, artifactId],
    );
    await m.query(
      "UPDATE sites SET current_version_id=$1 WHERE id::text=$2 AND account_id=$3",
      [version.id, siteId, accountId],
    );
    for (const domainId of current.ids) {
      await m.query(
        "INSERT INTO publications(domain_id,site_id,state) VALUES ($1,$2,'Online') ON CONFLICT(domain_id) DO UPDATE SET site_id=EXCLUDED.site_id,state='Online'",
        [domainId, siteId],
      );
      await m.query(
        "INSERT INTO publication_history(approval_id,domain_id,version_id,actor,source) VALUES ($1,$2,$3,$4,'mcp')",
        [approvalId, domainId, version.id, accountId],
      );
    }
    await m.query(
      "UPDATE publication_approvals SET state='Consumed',version_id=$1 WHERE id::text=$2",
      [version.id, approvalId],
    );
    return { versionId: String(version.id) };
  });
}
