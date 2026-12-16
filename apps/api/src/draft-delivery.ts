import { basename, extname } from "node:path";
import {
  listSnapshotPaths,
  readDraftFile,
  readSiteDraft,
} from "@codomain/content/composition";
import { versionSettingsSchema } from "@codomain/contracts/mcp-sites";
import { lockSiteOwnerAccess } from "@codomain/identity/composition";
import type { createLocalDataSource } from "@codomain/operations/composition";
import {
  draftPathCandidates,
  parseDraftHostname,
  readActiveDraftLink,
  readPreview,
  readPublishingSite,
  readSeoVersion,
  resolveCustomerRoute,
  publicPagePath,
} from "@codomain/publishing/composition";
import {
  lockDeliverySite,
  readDraftDeliverySite,
} from "@codomain/sites/composition";
import { admitTraffic } from "@codomain/usage/composition";

const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".htm", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json"],
  [".xml", "application/xml"],
  [".txt", "text/plain; charset=utf-8"],
  [".csv", "text/csv; charset=utf-8"],
  [".webmanifest", "application/manifest+json"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".gif", "image/gif"],
  [".webp", "image/webp"],
  [".avif", "image/avif"],
  [".ico", "image/x-icon"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
  [".ttf", "font/ttf"],
  [".otf", "font/otf"],
  [".eot", "application/vnd.ms-fontobject"],
  [".pdf", "application/pdf"],
  [".doc", "application/msword"],
  [
    ".docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  [".zip", "application/zip"],
  [".mp4", "video/mp4"],
  [".webm", "video/webm"],
  [".mp3", "audio/mpeg"],
  [".wav", "audio/wav"],
  [".ogg", "audio/ogg"],
]);
const downloads = new Set([".doc", ".docx", ".zip"]);

export function createDraftDelivery(
  database: ReturnType<typeof createLocalDataSource>,
  suffix: string,
  admit: (
    ...args: Parameters<typeof admitTraffic>
  ) => ReturnType<typeof admitTraffic> = admitTraffic,
) {
  return (hostname: string, uri: string, navigation = false) => {
    const normalized = hostname.toLowerCase();
    const preview = normalized.startsWith("pr-");
    const host = parseDraftHostname(normalized, suffix, preview);
    const ending = `.${suffix}`;
    const liveLabel = normalized.endsWith(ending)
      ? normalized.slice(0, -ending.length)
      : "";
    const siteLabel =
      host?.siteLabel ??
      (/^[a-z0-9][a-z0-9-]{0,31}$/.test(liveLabel) ? liveLabel : undefined);
    const paths = draftPathCandidates(uri.split("?", 1)[0] ?? "");
    if (!siteLabel || !paths.length) return Promise.resolve(undefined);

    return database.transaction(async (manager) => {
      const site = await readDraftDeliverySite(manager, siteLabel);
      if (!site) return undefined;
      const ownerAccess = await lockSiteOwnerAccess(manager, site.accountId);
      if (ownerAccess === "missing") return undefined;
      const current = await lockDeliverySite(manager, site.accountId, site.id);
      if (current?.label !== siteLabel) return undefined;
      const unavailable = { kind: "unavailable" as const };
      if (ownerAccess === "deletion-pending")
        return !host && current.onlineBeforeOwnerDeletion
          ? unavailable
          : undefined;
      let snapshotId: string;
      let capturedSettings: object | undefined;
      if (!host) {
        if (current.state !== "online") return undefined;
        const { liveVersionId } = await readPublishingSite(manager, site.id);
        if (!liveVersionId) return undefined;
        const version = await readSeoVersion(manager, liveVersionId);
        if (version?.siteId !== site.id) return undefined;
        snapshotId = version.id;
        capturedSettings = version.settings;
      } else if (preview) {
        const version = await readPreview(
          manager,
          site.id,
          host.token,
          current.generation,
        );
        if (!version) return undefined;
        snapshotId = version.id;
        capturedSettings = version.settings;
      } else {
        const draft = await readSiteDraft(manager, site.id);
        if (!draft || draft.revision === 0) return undefined;
        const link = await readActiveDraftLink(
          manager,
          site.id,
          draft.id,
          current.generation,
        );
        if (link?.token !== host.token) return undefined;
        snapshotId = draft.id;
        capturedSettings = draft.settings;
      }
      if (current.restricted || ownerAccess === "restricted")
        return unavailable;
      const settings = versionSettingsSchema.parse(capturedSettings ?? {});
      const scope = { accountId: site.accountId, siteId: site.id, snapshotId };
      const deliver = async <T extends object | undefined>(
        result: T,
        meterBody = true,
      ) => {
        const admission = await admit(
          manager,
          {
            accountId: site.accountId,
            siteId: site.id,
            surface: !host ? "live" : preview ? "preview" : "draft",
          },
          new Date(),
          meterBody,
        );
        if (admission.status === "exhausted") return unavailable;
        if (result && admission.transferId)
          return { ...result, transferId: admission.transferId };
        return result;
      };
      const noIndex = Boolean(host) || current.liveIndexing === false;
      const indexingHeaders = noIndex ? { noIndex: true as const } : {};
      const directPath = !uri.split("?", 1)[0]?.endsWith("/")
        ? paths[0]
        : undefined;
      if (!host && noIndex && directPath === "robots.txt")
        return deliver({
          kind: "managed" as const,
          type: "text/plain; charset=utf-8",
          body: "User-agent: *\nDisallow: /\n",
          ...indexingHeaders,
        });
      if (!host && noIndex && directPath === "sitemap.xml")
        return deliver({ kind: "indexing-disabled" as const }, false);
      const exact = await readDraftFile(manager, scope, paths);
      const manifest = exact
        ? new Set([exact.path])
        : await listSnapshotPaths(manager, scope);
      const route = resolveCustomerRoute({
        uri,
        manifest,
        navigation,
        ...settings,
      });
      if (route.kind === "redirect" || route.kind === "missing")
        return deliver(
          route.kind === "redirect"
            ? {
                ...route,
                ...indexingHeaders,
                cache: host && !preview ? "no-store" : "no-cache",
              }
            : undefined,
          false,
        );
      if (route.kind === "discovery") {
        if (host) return deliver(undefined, false);
        const origin = `http://${normalized}`;
        if (route.path === "/robots.txt")
          return deliver({
            kind: "managed" as const,
            type: "text/plain; charset=utf-8",
            body: `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`,
          });
        const routes = settings.sitemapRoutes.length
          ? settings.sitemapRoutes
          : [...manifest]
              .filter((path) => /\.html?$/i.test(path) && path !== "404.html")
              .map(publicPagePath)
              .sort();
        return deliver({
          kind: "managed" as const,
          type: "application/xml; charset=utf-8",
          body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${routes.map((path) => `<url><loc>${origin}${path}</loc></url>`).join("")}</urlset>\n`,
        });
      }
      const file =
        exact?.path === route.path
          ? exact
          : await readDraftFile(manager, scope, [route.path]);
      if (!file || !/^[a-f0-9]{64}$/.test(file.sha256))
        return deliver(undefined, false);
      const extension = extname(file.path).toLowerCase();
      const filename = basename(file.path);
      return deliver({
        kind: undefined,
        ...(!host && indexingHeaders),
        ...(!host && { live: true as const }),
        ...((preview || !host) && {
          cache:
            route.status === 404
              ? "no-store"
              : !host &&
                  extension !== ".html" &&
                  extension !== ".htm" &&
                  !["robots.txt", "sitemap.xml"].includes(filename) &&
                  filename.split(/[._-]/).includes(file.sha256)
                ? "public, max-age=31536000, immutable"
                : "no-cache",
        }),
        ...(route.status === 404 && { status: 404 as const }),
        path: `/${site.accountId}/${file.sha256}`,
        type: contentTypes.get(extension) ?? "application/octet-stream",
        disposition:
          downloads.has(extension) && /^[\w.-]+$/.test(filename)
            ? `attachment; filename="${filename}"`
            : "inline",
      });
    });
  };
}
