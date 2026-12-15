import { basename, extname } from "node:path";
import { readDraftFile, readSiteDraft } from "@codomain/content/composition";
import { lockVerifiedSiteOwner } from "@codomain/identity/composition";
import type { createLocalDataSource } from "@codomain/operations/composition";
import {
  draftPathCandidates,
  parseDraftHostname,
  readActiveDraftLink,
  readPreview,
  readPublishingSite,
} from "@codomain/publishing/composition";
import {
  lockDraftLinkSite,
  readDraftDeliverySite,
} from "@codomain/sites/composition";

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
) {
  return (hostname: string, uri: string) => {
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
      if (!site || !(await lockVerifiedSiteOwner(manager, site.accountId)))
        return undefined;
      const current = await lockDraftLinkSite(
        manager,
        site.accountId,
        site.id,
        "pessimistic_read",
      );
      if (current?.label !== siteLabel) return undefined;
      let snapshotId: string;
      if (!host) {
        if (current.state !== "online") return undefined;
        const { liveVersionId } = await readPublishingSite(manager, site.id);
        if (!liveVersionId) return undefined;
        snapshotId = liveVersionId;
      } else if (preview) {
        const version = await readPreview(
          manager,
          site.id,
          host.token,
          current.generation,
        );
        if (!version) return undefined;
        snapshotId = version.id;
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
      }
      const file = await readDraftFile(
        manager,
        {
          accountId: site.accountId,
          siteId: site.id,
          snapshotId,
        },
        paths,
      );
      if (!file || !/^[a-f0-9]{64}$/.test(file.sha256)) return undefined;
      const extension = extname(file.path).toLowerCase();
      const filename = basename(file.path);
      return {
        ...((preview || !host) && { cache: "no-cache" }),
        path: `/${site.accountId}/${file.sha256}`,
        type: contentTypes.get(extension) ?? "application/octet-stream",
        disposition:
          downloads.has(extension) && /^[\w.-]+$/.test(filename)
            ? `attachment; filename="${filename}"`
            : "inline",
      };
    });
  };
}
