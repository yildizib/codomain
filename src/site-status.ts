import { DataSource } from "typeorm";

// Read all sections from one database snapshot so the selected version and hosts agree.
export async function siteStatus(
  db: DataSource,
  accountId: string,
  siteId: string,
) {
  if (!/^[1-9][0-9]{0,18}$/.test(siteId)) return undefined;
  return db.transaction("REPEATABLE READ", async (manager) => {
    const [site] = await manager.query(
      "SELECT id,name,current_version_id FROM sites WHERE id::text=$1 AND account_id=$2",
      [siteId, accountId],
    );
    if (!site) return undefined;
    const hosts = await manager.query(
      "SELECT d.id,d.hostname,d.state,d.source,p.state AS publication_state,c.source AS certificate_source,c.not_before AS certificate_not_before,c.not_after AS certificate_not_after, COALESCE(c.state='Ready' AND c.not_before<=clock_timestamp() AND c.not_after>clock_timestamp() AND NOT EXISTS (SELECT 1 FROM certificate_install_operations i WHERE i.domain_id=d.id),false) AS certificate_ready, (p.state='Online' AND (d.source='platform' OR (d.source IN ('custom_domain','custom_subdomain') AND c.state='Ready' AND c.not_before<=clock_timestamp() AND c.not_after>clock_timestamp() AND NOT EXISTS (SELECT 1 FROM certificate_install_operations i WHERE i.domain_id=d.id))) AND d.state='Active' AND EXISTS (SELECT 1 FROM site_versions v JOIN sealed_artifacts sa ON sa.id=v.artifact_id JOIN upload_operations o ON o.id=sa.operation_id AND o.state='Ready' JOIN upload_sessions u ON u.id=o.upload_id AND u.site_id=s.id AND u.account_id=s.account_id WHERE v.id=s.current_version_id AND v.site_id=s.id)) AS live FROM domains d JOIN sites s ON s.id=d.site_id AND s.account_id=d.account_id LEFT JOIN publications p ON p.domain_id=d.id AND p.site_id=s.id LEFT JOIN custom_certificates c ON c.domain_id=d.id WHERE s.id=$1 AND d.state <> 'Removed' ORDER BY d.id",
      [site.id],
    );
    const operations = await manager.query(
      "SELECT o.id,o.state,o.created_at,sa.id AS artifact_id FROM upload_sessions u JOIN upload_operations o ON o.upload_id=u.id LEFT JOIN sealed_artifacts sa ON sa.operation_id=o.id WHERE u.site_id=$1 AND u.account_id=$2 ORDER BY o.created_at DESC,o.id DESC",
      [site.id, accountId],
    );
    const previews = await manager.query(
      "SELECT p.id,p.artifact_id,p.created_at,p.expires_at,p.revoked_at FROM previews p JOIN sealed_artifacts sa ON sa.id=p.artifact_id JOIN upload_operations o ON o.id=sa.operation_id JOIN upload_sessions u ON u.id=o.upload_id WHERE u.site_id=$1 AND u.account_id=$2 ORDER BY p.created_at DESC,p.id DESC",
      [site.id, accountId],
    );
    const versions = await manager.query(
      "SELECT v.id,v.artifact_id,sa.operation_id,v.created_at FROM site_versions v JOIN sealed_artifacts sa ON sa.id=v.artifact_id WHERE v.site_id=$1 AND v.removed_at IS NULL ORDER BY v.created_at DESC,v.id DESC",
      [site.id],
    );
    const history = await manager.query(
      `SELECT * FROM (
        SELECT h.id,h.occurred_at,'scan' AS kind,h.new_state AS outcome,h.operation_id AS subject FROM operation_history h JOIN upload_operations o ON o.id=h.operation_id JOIN upload_sessions u ON u.id=o.upload_id WHERE u.site_id=$1 AND u.account_id=$2
        UNION ALL SELECT h.id,h.occurred_at,'preview',h.new_state,h.preview_id FROM preview_history h JOIN previews p ON p.id=h.preview_id JOIN sealed_artifacts sa ON sa.id=p.artifact_id JOIN upload_operations o ON o.id=sa.operation_id JOIN upload_sessions u ON u.id=o.upload_id WHERE u.site_id=$1 AND u.account_id=$2
        UNION ALL SELECT h.id,h.occurred_at,'publication',CASE WHEN h.new_state='Offline' THEN 'Offline' WHEN a.action='Rollback' THEN 'Rolled back' ELSE 'Published' END,h.version_id FROM publication_history h JOIN domains d ON d.id=h.domain_id JOIN site_versions v ON v.id=h.version_id AND v.site_id=d.site_id LEFT JOIN publication_approvals a ON a.id=h.approval_id AND a.site_id=d.site_id AND a.account_id=d.account_id WHERE d.site_id=$1 AND d.account_id=$2 AND (h.approval_id IS NULL OR a.id IS NOT NULL)
        UNION ALL SELECT h.id,h.occurred_at,'approval',h.new_state,h.approval_id FROM approval_history h JOIN publication_approvals a ON a.id=h.approval_id WHERE a.site_id=$1 AND a.account_id=$2
        UNION ALL SELECT f.approval_id,f.occurred_at,'publication failure',a.action || ' failed: ' || CASE f.reason WHEN 'binding_changed' THEN 'Approval binding changed' WHEN 'approval_expired' THEN 'Approval expired' ELSE 'Publication could not be applied' END,f.approval_id FROM publication_failures f JOIN publication_approvals a ON a.id=f.approval_id AND a.account_id=f.account_id AND a.site_id=f.site_id WHERE f.site_id=$1 AND f.account_id=$2
        UNION ALL SELECT v.id,v.created_at,'version','Created',v.id FROM site_versions v WHERE v.site_id=$1
        UNION ALL SELECT v.id,v.removed_at,'version', 'Removed (' || v.removal_reason || ', ' || v.removal_source || ', actor ' || v.removal_actor || ')',v.id FROM site_versions v WHERE v.site_id=$1 AND v.removed_at IS NOT NULL
      ) events ORDER BY occurred_at DESC,id DESC,kind`,
      [site.id, accountId],
    );
    return { site, hosts, operations, previews, versions, history };
  });
}
