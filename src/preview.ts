import { createHash, randomBytes } from "crypto";
import { createServer, Server } from "http";
import { open } from "fs/promises";
import { constants } from "fs";
import { join, extname } from "path";
import { parse } from "tldts";
import { DataSource } from "typeorm";
import {
  legacyPreviewLabel,
  pilotPreviewLabel,
  staticContentPolicy,
  staticFile,
  staticPilot,
} from "./static-profile";

const id = /^[1-9][0-9]{0,18}$/;
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function previewBase(): string {
  const base = process.env.PREVIEW_BASE_DOMAIN;
  const service = process.env.SERVICE_HOST;
  const platform = process.env.PLATFORM_BASE_DOMAIN;
  if (
    !base ||
    !service ||
    !platform ||
    [base, service, platform].some(
      (x) =>
        x !== x.toLowerCase() ||
        x.length > 253 ||
        !x.split(".").every((part) => label.test(part)),
    )
  )
    throw new Error("Invalid preview domain configuration");
  const domains = [base, service, platform].map((x) =>
    parse(x, { allowPrivateDomains: true }),
  );
  if (
    domains.some((x) => !x.domain || (!x.isIcann && !x.isPrivate)) ||
    (!staticPilot() &&
      (domains[0].domain === domains[1].domain ||
        domains[0].domain === domains[2].domain)) ||
    (staticPilot() && (base !== platform || service !== base))
  )
    throw new Error("Preview must use a separate registrable domain");
  const legacy = process.env.PREVIEW_LEGACY_BASE_DOMAIN;
  if (legacy) {
    const parsed = parse(legacy, { allowPrivateDomains: true });
    if (
      legacy !== legacy.toLowerCase() ||
      legacy.length > 253 ||
      !legacy.split(".").every((part) => label.test(part)) ||
      !parsed.domain ||
      (!parsed.isIcann && !parsed.isPrivate) ||
      parsed.domain === domains[1].domain ||
      parsed.domain === domains[2].domain
    )
      throw new Error("Invalid legacy preview domain");
  }
  return base;
}
export function previewTtlSeconds(): number {
  const raw = process.env.PREVIEW_TTL_SECONDS ?? "3600";
  if (!/^[0-9]+$/.test(raw)) throw new Error("Invalid PREVIEW_TTL_SECONDS");
  const value = Number(raw);
  if (
    !Number.isSafeInteger(value) ||
    value <= 0 ||
    value > Math.floor((8640000000000000 - Date.now()) / 1000)
  )
    throw new Error("Invalid PREVIEW_TTL_SECONDS");
  return value;
}
export async function listPreviewArtifacts(
  db: DataSource,
  sessionHash: string,
): Promise<
  {
    artifact_id: string;
    site_id: string;
    site_name: string;
    operation_id: string;
  }[]
> {
  return db.query(
    "SELECT sa.id AS artifact_id, s.id AS site_id, s.name AS site_name, o.id AS operation_id FROM sessions sess JOIN accounts a ON a.id=sess.account_id JOIN sites s ON s.account_id=a.id JOIN upload_sessions u ON u.site_id=s.id AND u.account_id=a.id JOIN upload_operations o ON o.upload_id=u.id AND o.state='Ready' JOIN sealed_artifacts sa ON sa.operation_id=o.id WHERE sess.token_hash=$1 AND sess.expires_at>now() AND a.status='Active' AND a.verified_at IS NOT NULL ORDER BY sa.id DESC",
    [sessionHash],
  );
}
export async function issuePreview(
  db: DataSource,
  sessionHash: string,
  artifactId: string,
) {
  if (!id.test(artifactId)) return undefined;
  const base = previewBase();
  const ttl = previewTtlSeconds();
  const secret = randomBytes(32).toString("hex");
  const host = `${staticPilot() ? "pv-" : ""}${randomBytes(16).toString("hex")}`;
  const row = await db.transaction(async (manager) => {
    const [owner] = await manager.query(
      "SELECT account_id FROM sessions WHERE token_hash=$1",
      [sessionHash],
    );
    const [account] = owner
      ? await manager.query(
          "SELECT id FROM accounts WHERE id=$1 AND status='Active' AND verified_at IS NOT NULL FOR UPDATE",
          [owner.account_id],
        )
      : [];
    const [session] = account
      ? await manager.query(
          "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
          [sessionHash, account.id],
        )
      : [];
    if (!session) return undefined;
    if (!account) return undefined;
    const [artifact] = await manager.query(
      "SELECT sa.id FROM sealed_artifacts sa JOIN upload_operations o ON o.id=sa.operation_id JOIN upload_sessions u ON u.id=o.upload_id JOIN sites s ON s.id=u.site_id AND s.account_id=u.account_id WHERE sa.id::text=$1 AND u.account_id=$2 AND o.state='Ready'",
      [artifactId, account.id],
    );
    if (!artifact) return undefined;
    const [preview] = await manager.query(
      "INSERT INTO previews(artifact_id,host_label,token_hash,expires_at) VALUES ($1,$2,$3,now()+($4 * interval '1 second')) RETURNING id",
      [artifactId, host, hash(secret), ttl],
    );
    await manager.query(
      "INSERT INTO preview_history(preview_id,previous_state,new_state,actor,source) VALUES ($1,NULL,'Active','customer','dashboard')",
      [preview.id],
    );
    return preview;
  });
  return row
    ? { id: row.id as string, url: `https://${host}.${base}/open/${secret}` }
    : undefined;
}
export async function revokePreview(
  db: DataSource,
  sessionHash: string,
  previewId: string,
) {
  if (!id.test(previewId)) return false;
  return db.transaction(async (manager) => {
    const [owner] = await manager.query(
      "SELECT account_id FROM sessions WHERE token_hash=$1",
      [sessionHash],
    );
    const [account] = owner
      ? await manager.query(
          "SELECT id FROM accounts WHERE id=$1 AND status='Active' AND verified_at IS NOT NULL FOR UPDATE",
          [owner.account_id],
        )
      : [];
    const [session] = account
      ? await manager.query(
          "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
          [sessionHash, account.id],
        )
      : [];
    if (!session) return false;
    if (!account) return false;
    const rows = await manager.query(
      "WITH changed AS (UPDATE previews p SET revoked_at=now() FROM sealed_artifacts sa JOIN upload_operations o ON o.id=sa.operation_id JOIN upload_sessions u ON u.id=o.upload_id JOIN sites s ON s.id=u.site_id AND s.account_id=u.account_id WHERE p.id::text=$1 AND p.artifact_id=sa.id AND u.account_id=$2 AND p.revoked_at IS NULL RETURNING p.id) SELECT id FROM changed",
      [previewId, account.id],
    );
    if (!rows.length) return false;
    await manager.query(
      "INSERT INTO preview_history(preview_id,previous_state,new_state,actor,source) VALUES ($1,'Active','Revoked','customer','dashboard')",
      [previewId],
    );
    return true;
  });
}
export function startPreviewServer(db: DataSource): Server | undefined {
  if (!process.env.PREVIEW_BASE_DOMAIN && !process.env.PREVIEW_LISTEN_HOST)
    return undefined;
  const base = previewBase();
  previewTtlSeconds();
  const root = process.env.CONTENT_ROOT;
  const host = process.env.PREVIEW_LISTEN_HOST;
  if (!root || !host) throw new Error("Invalid preview listener configuration");
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self' data:; worker-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    const deny = () => {
      res.statusCode = 404;
      res.end("Not found");
    };
    const hostname = (req.headers.host || "").split(":")[0].toLowerCase();
    const legacyBase = process.env.PREVIEW_LEGACY_BASE_DOMAIN;
    const suffix = `.${base}`;
    const legacySuffix = legacyBase ? `.${legacyBase}` : undefined;
    const hostLabel = hostname.endsWith(suffix)
      ? hostname.slice(0, -suffix.length)
      : legacySuffix && hostname.endsWith(legacySuffix)
        ? hostname.slice(0, -legacySuffix.length)
        : "";
    const pilot = staticPilot() && hostname.endsWith(suffix);
    const validHost = pilot
      ? pilotPreviewLabel.test(hostLabel)
      : legacyPreviewLabel.test(hostLabel);
    if (!validHost || req.method !== "GET") return deny();
    if (pilot) res.setHeader("Content-Security-Policy", staticContentPolicy);
    const url = new URL(req.url || "/", "https://preview.invalid");
    const opening = /^\/open\/([a-f0-9]{64})$/.exec(url.pathname);
    const cookie = req.headers.cookie
      ?.split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("__Host-preview="))
      ?.slice(15);
    const token = opening?.[1] || cookie;
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return deny();
    try {
      const [record] = await db.query(
        "SELECT sa.storage_key,sa.manifest,EXTRACT(EPOCH FROM (p.expires_at-clock_timestamp())) AS remaining_seconds FROM previews p JOIN sealed_artifacts sa ON sa.id=p.artifact_id WHERE p.host_label=$1 AND (CASE WHEN $3 THEN p.session_hash ELSE p.token_hash END)=$2 AND (NOT $3 OR p.session_expires_at>clock_timestamp()) AND p.revoked_at IS NULL AND p.expires_at>clock_timestamp()",
        [hostLabel, hash(token), pilot && !opening],
      );
      if (!record) return deny();
      if (opening) {
        let cookieToken = token;
        if (pilot) {
          cookieToken = randomBytes(32).toString("hex");
          const [updated] = await db.query(
            "UPDATE previews SET session_hash=$3,session_expires_at=LEAST(expires_at,clock_timestamp()+interval '1 hour') WHERE host_label=$1 AND token_hash=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp() RETURNING id",
            [hostLabel, hash(token), hash(cookieToken)],
          );
          if (!updated) return deny();
        }
        res.setHeader(
          "Set-Cookie",
          `__Host-preview=${cookieToken}; Path=/; Secure; HttpOnly; SameSite=Strict${pilot ? `; Max-Age=${Math.max(0, Math.min(3600, Math.floor(Number(record.remaining_seconds))))}` : ""}`,
        );
        res.writeHead(303, { Location: "/" });
        res.end();
        return;
      }
      let path: string;
      try {
        path = decodeURIComponent(url.pathname.slice(1) || "index.html");
      } catch {
        return deny();
      }
      if (pilot && !staticFile(path)) return deny();
      const files = record.manifest as {
        path: string;
        fileId: string;
        size: number;
      }[];
      const file = Array.isArray(files)
        ? files.find((f) => f.path === path)
        : undefined;
      if (
        !file ||
        !id.test(file.fileId) ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
          record.storage_key,
        )
      )
        return deny();
      const handle = await open(
        join(root, record.storage_key, file.fileId),
        constants.O_RDONLY | constants.O_NOFOLLOW,
      );
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size !== file.size) return deny();
        const types: Record<string, string> = {
          ".html": "text/html; charset=utf-8",
          ".css": "text/css; charset=utf-8",
          ".js": "text/javascript; charset=utf-8",
          ".json": "application/json",
          ".png": "image/png",
          ".jpg": "image/jpeg",
          ".jpeg": "image/jpeg",
          ".svg": "image/svg+xml",
          ".webp": "image/webp",
        };
        res.setHeader(
          "Content-Type",
          types[extname(path).toLowerCase()] || "application/octet-stream",
        );
        const stream = handle.createReadStream({ autoClose: false });
        await new Promise<void>((resolve, reject) => {
          stream.on("error", reject);
          res.on("close", resolve);
          stream.pipe(res);
        });
      } finally {
        await handle.close();
      }
    } catch {
      return deny();
    }
  });
  server.listen(Number(process.env.PREVIEW_PORT || 3003), host);
  return server;
}
