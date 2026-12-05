import { DataSource, EntityManager } from "typeorm";
import { UploadAuth } from "./uploads";
import { PublicationError, authorize } from "./publication";
import { observeReplay } from "./activity";

const id = /^[1-9][0-9]{0,18}$/;
export async function lockSite(
  m: EntityManager,
  accountId: string,
  siteId: string,
) {
  const [site] = await m.query(
    "SELECT id,current_version_id FROM sites WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
    [siteId, accountId],
  );
  if (!site) throw new PublicationError("not_found");
  return site;
}
export async function pruneVersions(
  m: EntityManager,
  accountId: string,
  siteId: string,
  actor: string,
  source: string,
  at?: string,
) {
  await m.query(
    `WITH instant AS (SELECT COALESCE($5::timestamptz,clock_timestamp()) AS at), ranked AS (
    SELECT id, row_number() OVER (ORDER BY created_at DESC,id DESC) AS rank FROM site_versions WHERE site_id::text=$1 AND removed_at IS NULL
  ) UPDATE site_versions v SET removed_at=instant.at, removal_actor=$3, removal_source=$4, removal_reason='automatic'
  FROM ranked,instant WHERE v.id=ranked.id AND ranked.rank>50 AND v.id IS DISTINCT FROM (SELECT current_version_id FROM sites WHERE id::text=$1)
  AND NOT EXISTS (SELECT 1 FROM publication_approvals a WHERE a.site_id=v.site_id AND a.account_id=$2 AND a.target_version_id=v.id AND a.action='Rollback' AND a.state IN ('Pending','Approved') AND a.expires_at>instant.at AND NOT EXISTS (SELECT 1 FROM publication_failures f WHERE f.approval_id=a.id))`,
    [siteId, accountId, actor, source, at ?? null],
  );
}
export async function listVersions(
  db: DataSource,
  auth: UploadAuth,
  siteId: string,
) {
  if (!id.test(siteId)) throw new PublicationError("invalid");
  return db.transaction(async (m) => {
    const accountId = await authorize(m, auth);
    await lockSite(m, accountId, siteId);
    return m.query(
      "SELECT v.id,v.artifact_id,sa.operation_id,v.created_at FROM site_versions v JOIN sealed_artifacts sa ON sa.id=v.artifact_id WHERE v.site_id::text=$1 AND v.removed_at IS NULL ORDER BY v.created_at DESC,v.id DESC",
      [siteId],
    );
  });
}
export async function removeVersion(
  db: DataSource,
  auth: UploadAuth | { kind: "dashboard"; sessionHash: string },
  siteId: string,
  versionId: string,
) {
  if (!id.test(siteId) || !id.test(versionId))
    throw new PublicationError("invalid");
  return db.transaction(async (m) => {
    let accountId: string;
    if ("sessionHash" in auth) {
      const [owner] = await m.query(
        "SELECT account_id FROM sessions WHERE token_hash=$1",
        [auth.sessionHash],
      );
      if (!owner) throw new PublicationError("forbidden");
      const [account] = await m.query(
        "SELECT id FROM accounts WHERE id=$1 AND status='Active' AND verified_at IS NOT NULL FOR UPDATE",
        [owner.account_id],
      );
      const [session] = account
        ? await m.query(
            "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
            [auth.sessionHash, account.id],
          )
        : [];
      if (!session) throw new PublicationError("forbidden");
      accountId = String(account.id);
    } else accountId = await authorize(m, auth);
    const site = await lockSite(m, accountId, siteId);
    const [version] = await m.query(
      "SELECT id,removed_at FROM site_versions WHERE id::text=$1 AND site_id::text=$2",
      [versionId, siteId],
    );
    if (!version) throw new PublicationError("not_found");
    if (version.removed_at) {
      await observeReplay(
        m,
        accountId,
        "credentialId" in auth ? auth.credentialId : null,
        "sessionHash" in auth ? "dashboard" : "mcp",
        "version_remove",
        "version",
        versionId,
      );
      return { removed: true };
    }
    const [instant] = await m.query("SELECT clock_timestamp()::text AS at");
    const [pin] = await m.query(
      "SELECT 1 FROM publication_approvals a WHERE a.site_id::text=$1 AND a.account_id=$2 AND a.target_version_id::text=$3 AND a.action='Rollback' AND a.state IN ('Pending','Approved') AND a.expires_at>$4 AND NOT EXISTS (SELECT 1 FROM publication_failures f WHERE f.approval_id=a.id) LIMIT 1",
      [siteId, accountId, versionId, instant.at],
    );
    if (String(site.current_version_id) === versionId || pin)
      throw new PublicationError("protected");
    await m.query(
      "UPDATE site_versions SET removed_at=$1,removal_actor=$2,removal_source=$3,removal_reason='manual' WHERE id::text=$4 AND removed_at IS NULL",
      [
        instant.at,
        accountId,
        "sessionHash" in auth ? "dashboard" : "mcp",
        versionId,
      ],
    );
    await pruneVersions(
      m,
      accountId,
      siteId,
      accountId,
      "sessionHash" in auth ? "dashboard" : "mcp",
      instant.at,
    );
    return { removed: true };
  });
}
