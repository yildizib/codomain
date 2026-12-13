import { createServer, Server } from "http";
import { isIP } from "net";
import { DataSource } from "typeorm";
import { previewBase } from "./preview";
import {
  legacyPreviewLabel,
  pilotPreviewLabel,
  staticPilot,
  checkStaticPilotCollisions,
} from "./static-profile";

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
    if (url.pathname === "/tls/startup" && !url.search && staticPilot()) {
      try {
        await checkStaticPilotCollisions(db);
        res.writeHead(200);
        res.end();
      } catch {
        deny();
      }
      return;
    }
    const domains = url.searchParams.getAll("domain");
    const domain = domains[0]?.toLowerCase();
    if (
      url.pathname !== "/tls/permission" ||
      domains.length !== 1 ||
      !domain ||
      domain.length > 253
    )
      return deny();
    const extractLabel = (candidate: string | undefined) =>
      candidate && domain.endsWith(`.${candidate}`)
        ? domain.slice(0, -(candidate.length + 1))
        : "";
    const platformBases = [
      base,
      ...(process.env.PLATFORM_LEGACY_BASE_DOMAINS || "")
        .split(",")
        .filter(Boolean),
    ];
    const platformLabels = platformBases.map((candidate) => ({
      candidate,
      part: extractLabel(candidate),
    }));
    const pilotLabel = staticPilot() ? extractLabel(preview) : "";
    const legacyLabel = extractLabel(
      staticPilot() ? process.env.PREVIEW_LEGACY_BASE_DOMAIN : preview,
    );
    try {
      let rows;
      if (
        pilotPreviewLabel.test(pilotLabel) ||
        legacyPreviewLabel.test(legacyLabel)
      )
        rows = await db.query(
          "SELECT 1 FROM previews WHERE host_label=$1 AND revoked_at IS NULL AND expires_at>now() LIMIT 1",
          [pilotLabel || legacyLabel],
        );
      else if (
        platformLabels.some(
          ({ candidate, part }) =>
            label.test(part) &&
            !(
              staticPilot() &&
              candidate === base &&
              pilotPreviewLabel.test(part)
            ),
        )
      )
        rows = await db.query(
          "SELECT 1 FROM domains WHERE hostname=$1 AND source='platform' AND state='Active' LIMIT 1",
          [domain],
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
