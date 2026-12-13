import { observeReplay } from "./activity";
import { createHash } from "crypto";
import { DataSource, EntityManager } from "typeorm";
import { UploadAuth } from "./uploads";
import { lockSite, pruneVersions } from "./version-retention";
import { staticPilot } from "./static-profile";

export class PublicationError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}
const id = /^[1-9][0-9]{0,18}$/;
export async function authorize(m: EntityManager, auth: UploadAuth) {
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
  action: "Publish" | "Rollback",
) {
  const [artifact] = await m.query(
    "SELECT sa.manifest FROM sealed_artifacts sa JOIN upload_operations o ON o.id=sa.operation_id AND o.state='Ready' JOIN upload_sessions u ON u.id=o.upload_id JOIN sites s ON s.id=u.site_id AND s.account_id=u.account_id WHERE sa.id::text=$1 AND s.id::text=$2 AND s.account_id=$3",
    [artifactId, siteId, accountId],
  );
  if (!artifact) throw new PublicationError("not_found");
  const domains = await m.query(
    "SELECT d.id::text AS id FROM domains d LEFT JOIN publications p ON p.domain_id=d.id AND p.site_id=d.site_id WHERE d.site_id::text=$1 AND d.account_id=$2 AND ((d.source='platform' AND d.state='Active') OR (d.source IN ('custom_domain','custom_subdomain') AND (d.state='Active' OR ($3='Publish' AND d.state='Pending' AND p.domain_id IS NULL)) AND EXISTS (SELECT 1 FROM custom_certificates c WHERE c.domain_id=d.id AND c.state='Ready' AND c.not_before<=clock_timestamp() AND c.not_after>clock_timestamp() AND NOT EXISTS (SELECT 1 FROM certificate_install_operations i WHERE i.domain_id=d.id)))) AND (p.state='Online' OR ($3='Publish' AND p.domain_id IS NULL)) ORDER BY d.id",
    [siteId, accountId, action],
  );
  if (!domains.length) throw new PublicationError("no_targets");
  return {
    digest: createHash("sha256")
      .update(JSON.stringify(artifact.manifest))
      .digest("hex"),
    ids: domains.map((d: { id: string }) => d.id),
  };
}
async function resolveArtifact(
  m: EntityManager,
  accountId: string,
  siteId: string,
  operationId: string,
): Promise<string> {
  const [row] = await m.query(
    "SELECT sa.id FROM upload_operations o JOIN upload_sessions u ON u.id=o.upload_id JOIN sites s ON s.id=u.site_id AND s.account_id=u.account_id JOIN sealed_artifacts sa ON sa.operation_id=o.id WHERE o.id::text=$1 AND o.state='Ready' AND s.id::text=$2 AND s.account_id=$3",
    [operationId, siteId, accountId],
  );
  if (!row) throw new PublicationError("not_found");
  return String(row.id);
}
async function history(
  m: EntityManager,
  approvalId: string,
  previous: string | null,
  next: string,
  actor: string,
  source: string,
) {
  await m.query(
    "INSERT INTO approval_history(approval_id,previous_state,new_state,actor,source) VALUES ($1,$2,$3,$4,$5)",
    [approvalId, previous, next, actor, source],
  );
}
export async function decidePublication(
  db: DataSource,
  sessionHash: string,
  approvalId: string,
  decision: string,
): Promise<boolean> {
  return db.transaction(async (m) => {
    const [owner] = await m.query(
      "SELECT account_id FROM sessions WHERE token_hash=$1 AND expires_at>clock_timestamp()",
      [sessionHash],
    );
    if (!owner) return false;
    const [account] = await m.query(
      "SELECT id FROM accounts WHERE id=$1 AND status='Active' AND verified_at IS NOT NULL FOR UPDATE",
      [owner.account_id],
    );
    if (!account) return false;
    const [session] = await m.query(
      "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
      [sessionHash, account.id],
    );
    if (!session || !["Approved", "Denied"].includes(decision)) return false;
    const [binding] = await m.query(
      "SELECT site_id FROM publication_approvals WHERE id::text=$1 AND account_id=$2",
      [approvalId, account.id],
    );
    if (!binding) return false;
    await lockSite(m, String(account.id), String(binding.site_id));
    const [approval] = await m.query(
      "SELECT id FROM publication_approvals WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
      [approvalId, account.id],
    );
    if (!approval) return false;
    const rows = await m.query(
      "WITH changed AS (UPDATE publication_approvals SET state=$1,decided_by=$2,decided_at=clock_timestamp() WHERE id::text=$3 AND account_id=$2 AND state='Pending' AND expires_at>clock_timestamp() AND EXISTS (SELECT 1 FROM sessions WHERE token_hash=$4 AND account_id=$2 AND expires_at>clock_timestamp()) RETURNING id) SELECT id FROM changed",
      [decision, account.id, approvalId, sessionHash],
    );
    if (!rows.length) return false;
    await history(
      m,
      approvalId,
      "Pending",
      decision,
      String(account.id),
      "dashboard",
    );
    return true;
  });
}
export async function requestPublication(
  db: DataSource,
  auth: UploadAuth,
  siteId: string,
  operationId: string,
  key: string,
  action: "Publish" | "Rollback" = "Publish",
  targetVersionId?: string,
) {
  if (
    !id.test(siteId) ||
    !id.test(operationId) ||
    !["Publish", "Rollback"].includes(action) ||
    (action === "Rollback" &&
      (!targetVersionId || !id.test(targetVersionId))) ||
    (action === "Publish" && targetVersionId !== undefined) ||
    !/^[A-Za-z0-9._:-]{1,128}$/.test(key)
  )
    throw new PublicationError("invalid");
  return db.transaction(async (m) => {
    const accountId = await authorize(m, auth);
    await lockSite(m, accountId, siteId);
    const artifactId = await resolveArtifact(m, accountId, siteId, operationId);
    if (action === "Rollback") {
      const [target] = await m.query(
        "SELECT id FROM site_versions WHERE id::text=$1 AND site_id::text=$2 AND artifact_id::text=$3 AND removed_at IS NULL",
        [targetVersionId, siteId, artifactId],
      );
      if (!target) throw new PublicationError("not_found");
    }
    const current = await binding(m, accountId, siteId, artifactId, action);
    const [existing] = await m.query(
      "SELECT * FROM publication_approvals WHERE account_id=$1 AND request_key=$2",
      [accountId, key],
    );
    if (existing) {
      if (
        existing.action !== action ||
        (existing.target_version_id === null
          ? undefined
          : String(existing.target_version_id)) !== targetVersionId ||
        String(existing.site_id) !== siteId ||
        String(existing.artifact_id) !== artifactId ||
        existing.artifact_digest !== current.digest ||
        JSON.stringify(existing.domain_ids) !== JSON.stringify(current.ids)
      )
        throw new PublicationError("conflict");
      await observeReplay(
        m,
        accountId,
        auth.credentialId,
        "mcp",
        "publication_request",
        "approval",
        String(existing.id),
      );
      return { id: String(existing.id) };
    }
    const [row] = await m.query(
      "INSERT INTO publication_approvals(account_id,site_id,artifact_id,artifact_digest,action,domain_ids,request_key,expires_at,state,target_version_id) VALUES ($1,$2,$3,$4,$7,$5::jsonb,$6,now()+interval '1 hour','Pending',$8) RETURNING id",
      [
        accountId,
        siteId,
        artifactId,
        current.digest,
        JSON.stringify(current.ids),
        key,
        action,
        targetVersionId ?? null,
      ],
    );
    await history(m, String(row.id), null, "Pending", accountId, "mcp");
    return { id: String(row.id) };
  });
}
export async function applyPublication(
  db: DataSource,
  auth: UploadAuth,
  approvalId: string,
  siteId: string,
  operationId: string,
  action: "Publish" | "Rollback" = "Publish",
  targetVersionId?: string,
) {
  if (
    !["Publish", "Rollback"].includes(action) ||
    (action === "Rollback" &&
      (!targetVersionId || !id.test(targetVersionId))) ||
    (action === "Publish" && targetVersionId !== undefined) ||
    ![approvalId, siteId, operationId].every((x) => id.test(x))
  )
    throw new PublicationError("invalid");
  return db.transaction(async (m) => {
    const accountId = await authorize(m, auth);
    await lockSite(m, accountId, siteId);
    const artifactId = await resolveArtifact(m, accountId, siteId, operationId);
    const [approval] = await m.query(
      "SELECT *,expires_at>clock_timestamp() AS valid FROM publication_approvals WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
      [approvalId, accountId],
    );
    if (
      !approval ||
      approval.action !== action ||
      (approval.target_version_id === null
        ? undefined
        : String(approval.target_version_id)) !== targetVersionId ||
      String(approval.site_id) !== siteId ||
      String(approval.artifact_id) !== artifactId
    )
      throw new PublicationError("conflict");
    const [failure] = await m.query(
      "SELECT reason FROM publication_failures WHERE approval_id=$1 AND account_id=$2 AND site_id::text=$3",
      [approvalId, accountId, siteId],
    );
    if (failure) return { failure: failure.reason };
    if (approval.state === "Consumed") {
      await observeReplay(
        m,
        accountId,
        auth.credentialId,
        "mcp",
        "publication_apply",
        "approval",
        String(approval.id),
      );
      return { versionId: String(approval.version_id) };
    }
    if (approval.state !== "Approved" || !approval.valid)
      throw new PublicationError("not_approved");
    await m.query("SAVEPOINT publication_switch");
    try {
      const current = await binding(m, accountId, siteId, artifactId, action);
      if (action === "Rollback") {
        const [target] = await m.query(
          "SELECT id FROM site_versions WHERE id::text=$1 AND site_id::text=$2 AND artifact_id::text=$3 AND removed_at IS NULL",
          [targetVersionId, siteId, artifactId],
        );
        if (!target) throw new PublicationError("target_unavailable");
      }
      if (
        approval.artifact_digest !== current.digest ||
        JSON.stringify(approval.domain_ids) !== JSON.stringify(current.ids)
      )
        throw new PublicationError("conflict");
      const [fresh] = await m.query(
        "WITH changed AS (UPDATE publication_approvals SET state='Consumed' WHERE id::text=$1 AND state='Approved' AND expires_at>clock_timestamp() RETURNING id) SELECT id FROM changed",
        [approvalId],
      );
      if (!fresh) throw new PublicationError("not_approved");
      const [site] = await m.query(
        "SELECT current_version_id FROM sites WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
        [siteId, accountId],
      );
      const [version] =
        action === "Rollback"
          ? [{ id: targetVersionId }]
          : await m.query(
              "INSERT INTO site_versions(site_id,artifact_id) VALUES ($1,$2) RETURNING id",
              [siteId, artifactId],
            );
      await m.query(
        "UPDATE sites SET current_version_id=$1 WHERE id::text=$2 AND account_id=$3",
        [version.id, siteId, accountId],
      );
      for (const domainId of current.ids) {
        const activated = await m.query(
          "UPDATE domains SET state='Active' WHERE id=$1 AND site_id=$2 AND account_id=$3 AND source IN ('custom_domain','custom_subdomain') AND state='Pending' RETURNING id",
          [domainId, siteId, accountId],
        );
        if (activated.length)
          await m.query(
            "INSERT INTO domain_history(domain_id,previous_state,new_state,actor,source) VALUES ($1,'Pending','Active',$2,'mcp')",
            [domainId, accountId],
          );
        const [previous] = await m.query(
          "SELECT state FROM publications WHERE domain_id=$1 AND site_id=$2 FOR UPDATE",
          [domainId, siteId],
        );
        await m.query(
          "INSERT INTO publications(domain_id,site_id,state,static_platform) SELECT d.id,$2,'Online',($3 AND d.source='platform' AND right(d.hostname,length($4)+1)='.' || $4) FROM domains d WHERE d.id=$1 ON CONFLICT(domain_id) DO UPDATE SET site_id=EXCLUDED.site_id,state='Online',static_platform=publications.static_platform OR EXCLUDED.static_platform",
          [
            domainId,
            siteId,
            staticPilot(),
            process.env.PLATFORM_BASE_DOMAIN || "",
          ],
        );
        await m.query(
          "INSERT INTO publication_history(approval_id,domain_id,version_id,actor,source,previous_state,new_state,previous_version_id) VALUES ($1,$2,$3,$4,'mcp',$5,'Online',$6)",
          [
            approvalId,
            domainId,
            version.id,
            accountId,
            previous?.state ?? null,
            previous?.state === "Online" ? site.current_version_id : null,
          ],
        );
      }
      const [consumed] = await m.query(
        "WITH changed AS (UPDATE publication_approvals SET version_id=$1 WHERE id::text=$2 AND state='Consumed' AND expires_at>clock_timestamp() RETURNING id) SELECT id FROM changed",
        [version.id, approvalId],
      );
      if (!consumed) throw new PublicationError("not_approved");
      await history(m, approvalId, "Approved", "Consumed", accountId, "mcp");
      await pruneVersions(m, accountId, siteId, accountId, "mcp");
      return { versionId: String(version.id) };
    } catch (error) {
      if (!(error instanceof PublicationError)) throw error;
      await m.query("ROLLBACK TO SAVEPOINT publication_switch");
      const reason =
        error.code === "not_approved" ? "approval_expired" : "binding_changed";
      await m.query(
        "INSERT INTO publication_failures(approval_id,account_id,site_id,reason) VALUES ($1,$2,$3,$4)",
        [approvalId, accountId, siteId, reason],
      );
      return { failure: reason };
    }
  });
}
export async function offlinePublication(
  db: DataSource,
  sessionHash: string,
  domainId: string,
): Promise<boolean> {
  if (!id.test(domainId)) return false;
  return db.transaction(async (m) => {
    const [owner] = await m.query(
      "SELECT account_id FROM sessions WHERE token_hash=$1 AND expires_at>clock_timestamp()",
      [sessionHash],
    );
    if (!owner) return false;
    const [account] = await m.query(
      "SELECT id FROM accounts WHERE id=$1 AND verified_at IS NOT NULL FOR UPDATE",
      [owner.account_id],
    );
    if (!account) return false;
    const [session] = await m.query(
      "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
      [sessionHash, account.id],
    );
    if (!session) return false;
    const [domain] = await m.query(
      "SELECT d.site_id,s.current_version_id FROM domains d JOIN sites s ON s.id=d.site_id AND s.account_id=d.account_id WHERE d.id::text=$1 AND d.account_id=$2 FOR UPDATE OF s",
      [domainId, account.id],
    );
    if (!domain) return false;
    const [changed] = await m.query(
      "WITH changed AS (UPDATE publications SET state='Offline' WHERE domain_id::text=$1 AND site_id=$2 AND state='Online' RETURNING domain_id) SELECT domain_id FROM changed",
      [domainId, domain.site_id],
    );
    if (changed)
      await m.query(
        "INSERT INTO publication_history(approval_id,domain_id,version_id,actor,source,previous_state,new_state,previous_version_id) VALUES (NULL,$1,$2,$3,'dashboard','Online','Offline',$2)",
        [domainId, domain.current_version_id, account.id],
      );
    else
      await observeReplay(
        m,
        account.id,
        null,
        "dashboard",
        "publication_offline",
        "domain",
        domainId,
      );
    return true;
  });
}
