import { createServer, Server } from "http";
import { isIP } from "net";
import { DataSource } from "typeorm";
import { previewBase } from "./preview";

const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function startTlsPermission(db: DataSource): Server | undefined {
  const base = process.env.PLATFORM_BASE_DOMAIN;
  const host = process.env.TLS_PERMISSION_HOST;
  if (!base && !host) return undefined;
  const peer = process.env.TRUSTED_PROXY_IP?.replace(/^::ffff:/, "");
  if (
    !base ||
    !host ||
    !peer ||
    !isIP(peer) ||
    base !== base.toLowerCase() ||
    base.length > 253 ||
    !base.split(".").every((part) => label.test(part))
  )
    throw new Error("Invalid TLS permission configuration");

  const preview = process.env.PREVIEW_BASE_DOMAIN ? previewBase() : undefined;
  const server = createServer(async (req, res) => {
    const deny = () => {
      res.writeHead(403);
      res.end();
    };
    if (
      req.socket.remoteAddress?.replace(/^::ffff:/, "") !== peer ||
      req.method !== "GET"
    )
      return deny();
    const url = new URL(req.url || "/", "http://localhost");
    const domains = url.searchParams.getAll("domain");
    const domain = domains[0]?.toLowerCase();
    if (
      url.pathname !== "/tls/permission" ||
      domains.length !== 1 ||
      !domain ||
      domain.length > 253
    )
      return deny();
    const platformSuffix = `.${base}`;
    const previewSuffix = preview ? `.${preview}` : undefined;
    const platformLabel = domain.endsWith(platformSuffix)
      ? domain.slice(0, -platformSuffix.length)
      : "";
    const previewLabel =
      previewSuffix && domain.endsWith(previewSuffix)
        ? domain.slice(0, -previewSuffix.length)
        : "";
    try {
      let rows;
      if (label.test(platformLabel))
        rows = await db.query(
          "SELECT 1 FROM domains WHERE hostname=$1 AND source='platform' AND state='Active' LIMIT 1",
          [domain],
        );
      else if (/^[a-f0-9]{32}$/.test(previewLabel))
        rows = await db.query(
          "SELECT 1 FROM previews WHERE host_label=$1 AND revoked_at IS NULL AND expires_at>now() LIMIT 1",
          [previewLabel],
        );
      else return deny();
      if (!rows.length) return deny();
      res.writeHead(200);
      res.end();
    } catch {
      deny();
    }
  });
  server.listen(Number(process.env.TLS_PERMISSION_PORT || 3002), host);
  return server;
}
