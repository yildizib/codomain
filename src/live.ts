import { createServer, Server } from "http";
import { constants } from "fs";
import { open } from "fs/promises";
import { extname, join } from "path";
import { DataSource } from "typeorm";
import { staticContentPolicy, staticFile } from "./static-profile";

const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const id = /^[1-9][0-9]{0,18}$/;
const storageKey =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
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

export function startLiveServer(db: DataSource): Server | undefined {
  const host = process.env.LIVE_LISTEN_HOST;
  if (!host) return undefined;
  const root = process.env.CONTENT_ROOT;
  if (!root) throw new Error("Invalid live listener configuration");
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const deny = () => {
      if (!res.headersSent) res.writeHead(404);
      res.end("Not found");
    };
    const hostname = (req.headers.host || "")
      .replace(/:\d+$/, "")
      .toLowerCase();
    if (
      (req.method !== "GET" && req.method !== "HEAD") ||
      hostname.length > 253 ||
      !hostname.split(".").every((part) => label.test(part))
    )
      return deny();
    try {
      const [record] = await db.query(
        "SELECT sa.storage_key,sa.manifest,p.static_platform FROM domains d JOIN sites s ON s.id=d.site_id AND s.account_id=d.account_id JOIN publications p ON p.domain_id=d.id AND p.site_id=s.id AND p.state='Online' JOIN site_versions v ON v.id=s.current_version_id AND v.site_id=s.id JOIN sealed_artifacts sa ON sa.id=v.artifact_id JOIN upload_operations o ON o.id=sa.operation_id AND o.state='Ready' JOIN upload_sessions u ON u.id=o.upload_id AND u.site_id=s.id AND u.account_id=s.account_id WHERE d.hostname=$1 AND d.state='Active' AND (d.source='platform' OR (d.source IN ('custom_domain','custom_subdomain') AND EXISTS (SELECT 1 FROM custom_certificates c WHERE c.domain_id=d.id AND c.state='Ready' AND c.not_before<=clock_timestamp() AND c.not_after>clock_timestamp() AND NOT EXISTS (SELECT 1 FROM certificate_install_operations i WHERE i.domain_id=d.id)))) LIMIT 1",
        [hostname],
      );
      if (!record) return deny();
      let path: string;
      try {
        path = decodeURIComponent(
          new URL(req.url || "/", "http://live.invalid").pathname.slice(1) ||
            "index.html",
        );
      } catch {
        return deny();
      }
      if (record.static_platform) {
        res.setHeader("Content-Security-Policy", staticContentPolicy);
        res.setHeader("Referrer-Policy", "no-referrer");
        if (!staticFile(path)) return deny();
      }
      const files = record.manifest as {
        path: string;
        fileId: string;
        size: number;
      }[];
      const file = Array.isArray(files)
        ? files.find((item) => item.path === path)
        : undefined;
      if (
        !file ||
        !id.test(file.fileId) ||
        !storageKey.test(record.storage_key) ||
        !Number.isSafeInteger(file.size) ||
        file.size < 0
      )
        return deny();
      const handle = await open(
        join(root, record.storage_key, file.fileId),
        constants.O_RDONLY | constants.O_NOFOLLOW,
      );
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size !== file.size) return deny();
        res.setHeader(
          "Content-Type",
          types[extname(path).toLowerCase()] || "application/octet-stream",
        );
        res.setHeader("Content-Length", stat.size);
        if (req.method === "HEAD") {
          res.end();
          return;
        }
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
      deny();
    }
  });
  server.listen(Number(process.env.LIVE_PORT || 3004), host);
  return server;
}
