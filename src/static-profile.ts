import { DataSource } from "typeorm";
import { checkSelectedCertificates } from "./selected-certificate-preflight";

export const pilotPreviewLabel = /^pv-[a-f0-9]{32}$/;
export const legacyPreviewLabel = /^[a-f0-9]{32}$/;
export const staticContentPolicy =
  "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'none'; connect-src 'none'; img-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; sandbox allow-same-origin";

export function staticPilot(): boolean {
  const value = process.env.STATIC_PLATFORM_PREVIEW;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("Invalid STATIC_PLATFORM_PREVIEW");
}

export function staticFile(path: string): boolean {
  return /\.(?:html|css)$/i.test(path);
}

export async function checkStaticPilotCollisions(
  db: DataSource,
): Promise<void> {
  if (!staticPilot()) return;
  const base = process.env.PLATFORM_BASE_DOMAIN;
  const service = process.env.SERVICE_HOST;
  if (!base || process.env.PREVIEW_BASE_DOMAIN !== base || service !== base)
    throw new Error("Invalid static platform preview configuration");
  await checkSelectedCertificates(process.env.HTTPS_ROOT, base);
  const [collision] = await db.query(
    `SELECT EXISTS (
      SELECT 1 FROM domains
      WHERE hostname = $1 OR
        (right(hostname, length($2) + 1) = '.' || $2 AND
         left(hostname, length(hostname) - length($2) - 1) ~ '^pv-[a-f0-9]{32}$')
    ) AS found`,
    [service, base],
  );
  if (collision.found) throw new Error("Static platform hostname collision");
  const [legacy] = await db.query(
    "SELECT EXISTS (SELECT 1 FROM previews WHERE host_label ~ '^[a-f0-9]{32}$' AND revoked_at IS NULL AND expires_at > now()) AS found",
  );
  if (legacy.found && !process.env.PREVIEW_LEGACY_BASE_DOMAIN)
    throw new Error(
      "Active legacy previews require PREVIEW_LEGACY_BASE_DOMAIN",
    );
}
