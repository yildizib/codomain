"use client";

import type { SiteCatalogEntry } from "@codomain/contracts/sites";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ListRow } from "../../src/components/ui/list";
import { SiteTile } from "../../src/components/ui/site-tile";
import { StatusMark } from "../../src/components/ui/status-mark";
import { formatBytes } from "../../src/format-bytes";

/** Where a site opens: its detail page (the site is chosen by `site`). */
export const siteHref = (id: string) => `/sites/manage?site=${id}`;

/** One site as a row that opens it: tile, name, address, status. */
export function SiteRow({
  site,
  showTraffic = false,
}: {
  site: SiteCatalogEntry;
  showTraffic?: boolean;
}) {
  const t = useTranslations("sites");
  const language = useLocale();
  const online = site.state === "online";
  const preview =
    site.previewVersion !== null && site.previewVersion !== site.liveVersion
      ? site.previewVersion
      : null;
  const traffic = site.traffic;
  return (
    <ListRow asChild>
      <Link href={siteHref(site.id)}>
        <SiteTile name={site.name} size="md" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-semibold">{site.name}</span>
          <span className="truncate text-small text-muted">
            {site.hostname}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
            {online ? (
              <StatusMark kind="live">
                {site.liveVersion === null
                  ? t("status.liveNoVersion")
                  : t("status.live", { version: site.liveVersion })}
              </StatusMark>
            ) : (
              <StatusMark kind="off">{t("status.off")}</StatusMark>
            )}
            {preview !== null && (
              <span className="text-small text-muted">
                {t("status.preview", { version: preview })}
              </span>
            )}
          </span>
          {showTraffic && (
            <span className="mt-0.5 text-small text-muted">
              {traffic === null
                ? t("traffic.none")
                : traffic.limitBytes === null
                  ? t("traffic.noLimit", {
                      used: formatBytes(traffic.usedBytes, language),
                    })
                  : t("traffic.withLimit", {
                      used: formatBytes(traffic.usedBytes, language),
                      limit: formatBytes(traffic.limitBytes, language),
                    })}
            </span>
          )}
        </span>
      </Link>
    </ListRow>
  );
}
