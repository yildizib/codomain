import { DataSource, EntityManager } from "typeorm";

type ObservationAction =
  | "connection"
  | "site_read"
  | "version_list"
  | "version_remove"
  | "publication_request"
  | "publication_apply"
  | "subdomain_check"
  | "subdomain_suggest"
  | "subdomain_allocate"
  | "domain_change"
  | "upload_start"
  | "upload_finalize"
  | "upload_transfer"
  | "credential_issue"
  | "credential_activate"
  | "credential_revoke"
  | "preview_issue"
  | "preview_revoke"
  | "approval_preview"
  | "approval_decision"
  | "publication_offline";
type ObservationOutcome = "success" | "denied" | "failed" | "replayed";
/** Record activity best effort; callers that require it can check the outcome. */
export async function observeActivity(
  db: DataSource,
  accountId: string,
  source: "dashboard" | "mcp",
  action: ObservationAction,
  outcome: ObservationOutcome,
  credentialId?: string,
  resource?: { type: "site" | "upload"; id: string },
): Promise<boolean> {
  try {
    await db.query(
      "INSERT INTO customer_activity_observations(account_id,credential_id,action,source,outcome,resource_type,resource_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [
        accountId,
        credentialId ?? null,
        action,
        source,
        outcome,
        resource?.type ?? null,
        resource?.id ?? null,
      ],
    );
    return true;
  } catch {
    console.error("Customer activity observation failed");
    return false;
  }
}

export async function observeReplay(
  manager: EntityManager,
  accountId: string,
  credentialId: string | null,
  source: "dashboard" | "mcp",
  action: ObservationAction,
  resourceType?: "version" | "upload" | "operation" | "approval" | "domain",
  resourceId?: string,
) {
  await manager.query("SAVEPOINT activity_replay");
  try {
    await manager.query(
      "INSERT INTO customer_activity_observations(account_id,credential_id,action,source,outcome,resource_type,resource_id) VALUES ($1,$2,$3,$4,'replayed',$5,$6)",
      [
        accountId,
        credentialId,
        action,
        source,
        resourceType ?? null,
        resourceId ?? null,
      ],
    );
    await manager.query("RELEASE SAVEPOINT activity_replay");
  } catch {
    await manager.query("ROLLBACK TO SAVEPOINT activity_replay");
    await manager.query("RELEASE SAVEPOINT activity_replay");
    console.error("Customer activity observation failed");
  }
}

// Every branch is scoped before union and before pagination. Cursor timestamps are
// formatted in PostgreSQL, avoiding JavaScript Date's millisecond truncation.
const projection = `
SELECT h.occurred_at, 'account' AS kind, h.id, 'account' AS action, h.source, h.new_state AS outcome, NULL::text AS resource_type, NULL::text AS resource_id FROM account_history h WHERE h.account_id=$1
UNION ALL SELECT h.occurred_at,'credential',h.id,'credential',h.source,h.new_state,'credential',c.id::text FROM credential_history h JOIN mcp_credentials c ON c.id=h.credential_id WHERE c.account_id=$1
UNION ALL SELECT h.occurred_at,'purchase',h.id,'purchase',h.source,h.state,'site',p.site_id::text FROM purchase_history h JOIN domain_purchases p ON p.id=h.purchase_id JOIN sites ps ON ps.id=p.site_id AND ps.account_id=p.account_id WHERE p.account_id=$1
UNION ALL SELECT h.occurred_at,'custom_request',h.id,CASE WHEN h.new_state='Pending' THEN 'custom_domain_request' ELSE 'custom_domain_verified' END,h.source,h.new_state,'site',r.site_id::text FROM custom_domain_request_history h JOIN custom_domain_requests r ON r.id=h.request_id JOIN sites s ON s.id=r.site_id AND s.account_id=r.account_id WHERE r.account_id=$1
UNION ALL SELECT h.occurred_at,'domain',h.id,'domain',h.source,h.new_state,'domain',d.id::text FROM domain_history h JOIN domains d ON d.id=h.domain_id WHERE d.account_id=$1
UNION ALL SELECT h.occurred_at,'upload',h.id,'upload',h.source,h.new_state,'upload',u.id::text FROM upload_history h JOIN upload_sessions u ON u.id=h.upload_id WHERE u.account_id=$1
UNION ALL SELECT h.occurred_at,'operation',h.id,'operation',h.source,h.new_state,'operation',o.id::text FROM operation_history h JOIN upload_operations o ON o.id=h.operation_id JOIN upload_sessions u ON u.id=o.upload_id WHERE u.account_id=$1
UNION ALL SELECT h.occurred_at,'preview',h.id,'preview',h.source,h.new_state,'operation',o.id::text FROM preview_history h JOIN previews p ON p.id=h.preview_id JOIN sealed_artifacts a ON a.id=p.artifact_id JOIN upload_operations o ON o.id=a.operation_id JOIN upload_sessions u ON u.id=o.upload_id WHERE u.account_id=$1
UNION ALL SELECT h.occurred_at,'approval',h.id,'approval',h.source,h.new_state,'approval',a.id::text FROM approval_history h JOIN publication_approvals a ON a.id=h.approval_id WHERE a.account_id=$1
UNION ALL SELECT h.occurred_at,'publication',h.id,CASE WHEN h.new_state='Offline' THEN 'offline' WHEN a.action='Rollback' THEN 'rolled_back' ELSE 'published' END,h.source,h.new_state,'domain',d.id::text FROM publication_history h JOIN domains d ON d.id=h.domain_id JOIN site_versions v ON v.id=h.version_id AND v.site_id=d.site_id LEFT JOIN publication_approvals a ON a.id=h.approval_id AND a.site_id=d.site_id AND a.account_id=d.account_id WHERE d.account_id=$1 AND (h.approval_id IS NULL OR a.id IS NOT NULL)
UNION ALL SELECT f.occurred_at,'failure',f.approval_id,CASE WHEN a.action='Rollback' THEN 'rollback_apply' ELSE 'publication_apply' END,'mcp','failed','approval',a.id::text FROM publication_failures f JOIN publication_approvals a ON a.id=f.approval_id AND a.account_id=f.account_id AND a.site_id=f.site_id WHERE f.account_id=$1
UNION ALL SELECT v.created_at,'version_created',v.id,'version','system','created','version',v.id::text FROM site_versions v JOIN sites s ON s.id=v.site_id WHERE s.account_id=$1
UNION ALL SELECT v.removed_at,'version_removed',v.id,'version',v.removal_source,'removed','version',v.id::text FROM site_versions v JOIN sites s ON s.id=v.site_id WHERE s.account_id=$1 AND v.removed_at IS NOT NULL
UNION ALL SELECT m.occurred_at,'legacy',m.id,m.action,'mcp',m.outcome,CASE WHEN m.action='site_read' AND m.outcome='success' AND s.id IS NOT NULL THEN 'site' END,CASE WHEN m.action='site_read' AND m.outcome='success' THEN s.id::text END FROM mcp_activity m JOIN mcp_credentials c ON c.id=m.credential_id AND c.account_id=m.account_id LEFT JOIN sites s ON s.id::text=m.resource AND s.account_id=m.account_id WHERE m.account_id=$1 AND m.source='mcp' AND ((m.action='connection' AND m.outcome='success') OR (m.action='site_read' AND m.outcome IN ('success','denied')))
UNION ALL SELECT o.occurred_at,'observation',o.id,o.action,o.source,o.outcome,CASE WHEN v.id IS NOT NULL THEN 'version' WHEN os.id IS NOT NULL THEN 'site' WHEN u.id IS NOT NULL THEN 'upload' WHEN op.id IS NOT NULL THEN 'operation' WHEN ap.id IS NOT NULL THEN 'approval' WHEN d.id IS NOT NULL THEN 'domain' END,COALESCE(v.id,os.id,u.id,op.id,ap.id,d.id)::text FROM customer_activity_observations o LEFT JOIN mcp_credentials c ON c.id=o.credential_id AND c.account_id=o.account_id LEFT JOIN (site_versions v JOIN sites s ON s.id=v.site_id AND s.account_id=$1) ON o.resource_type='version' AND v.id=o.resource_id LEFT JOIN sites os ON o.resource_type='site' AND os.id=o.resource_id AND os.account_id=$1 LEFT JOIN upload_sessions u ON o.resource_type='upload' AND u.id=o.resource_id AND u.account_id=$1 LEFT JOIN (upload_operations op JOIN upload_sessions ou ON ou.id=op.upload_id AND ou.account_id=$1) ON o.resource_type='operation' AND op.id=o.resource_id LEFT JOIN publication_approvals ap ON o.resource_type='approval' AND ap.id=o.resource_id AND ap.account_id=$1 LEFT JOIN domains d ON o.resource_type='domain' AND d.id=o.resource_id AND d.account_id=$1 WHERE o.account_id=$1 AND (o.credential_id IS NULL OR c.id IS NOT NULL)`;

const cursorPattern =
  /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z)\|(account|credential|purchase|custom_request|domain|upload|operation|preview|approval|publication|failure|version_created|version_removed|legacy|observation)\|([1-9]\d{0,18})$/;
export async function activityPage(
  db: DataSource,
  accountId: string,
  cursor?: string,
) {
  let parts: RegExpExecArray | null = null;
  if (cursor !== undefined) {
    if (cursor.length > 256 || !/^[A-Za-z0-9_-]+$/.test(cursor))
      throw new Error("Invalid cursor");
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    if (
      Buffer.from(decoded).toString("base64url") !== cursor ||
      !(parts = cursorPattern.exec(decoded))
    )
      throw new Error("Invalid cursor");
    const date = new Date(parts[1]);
    if (
      parts[1].startsWith("0000-") ||
      Number.isNaN(date.valueOf()) ||
      date.toISOString().slice(0, 19) !== parts[1].slice(0, 19) ||
      BigInt(parts[3]) > 9223372036854775807n
    )
      throw new Error("Invalid cursor");
  }
  const rows = await db.query(
    `SELECT to_char(occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time,kind,id::text,action,CASE WHEN source IN ('dashboard','mcp','worker','system','super_admin') THEN source ELSE 'system' END AS source,CASE WHEN outcome IN ('Active','Inactive','Unverified','Verified','Pending','Revoked','Open','Accepted','Scanning','Ready','Failed','Approved','Denied','Consumed','Online','Offline','Removed','Queued','Reconciling','Registered','Conflict','RoutingReady','RoutingConflict','RoutingPending','created','removed','success','denied','failed','replayed') THEN outcome ELSE 'updated' END AS outcome,resource_type,resource_id FROM (${projection}) events WHERE ($2::timestamptz IS NULL OR (occurred_at,kind,id)<($2::timestamptz,$3::text,$4::bigint)) ORDER BY events.occurred_at DESC,events.kind DESC,events.id DESC LIMIT 51`,
    [accountId, parts?.[1] ?? null, parts?.[2] ?? null, parts?.[3] ?? null],
  );
  const more = rows.length > 50;
  const items = rows.slice(0, 50);
  const last = items.at(-1);
  return {
    items,
    next:
      more && last
        ? Buffer.from(`${last.time}|${last.kind}|${last.id}`).toString(
            "base64url",
          )
        : undefined,
  };
}
