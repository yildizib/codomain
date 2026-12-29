"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Card } from "../../../src/components/ui/card";
import { Notice } from "../../../src/components/ui/notice";
import { Progress } from "../../../src/components/ui/progress";
import { formatBytes } from "../../../src/format-bytes";
import { useSites, useStorage } from "./queries";

const nearLimit = 0.8;

/** Traffic per site this month. */
export function TrafficCard() {
  const t = useTranslations("usage");
  const locale = useLocale();
  const format = useFormatter();
  const sites = useSites();
  const limits = new Set(
    sites.data?.flatMap((site) =>
      site.traffic?.limitBytes ? [site.traffic.limitBytes] : [],
    ),
  );
  const [sharedLimit] = limits;
  const now = new Date();
  const renewal = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  );
  const renews = format.dateTime(renewal, {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  return (
    <Card padded className="flex flex-col gap-4">
      <div>
        <h2>{t("traffic.title")}</h2>
        {sites.data && sites.data.length > 0 && (
          <p className="text-small text-muted">
            {limits.size === 1 && sharedLimit
              ? t("traffic.perSite", {
                  limit: formatBytes(sharedLimit, locale),
                  date: renews,
                })
              : t("traffic.renews", { date: renews })}
          </p>
        )}
      </div>
      {sites.isPending && <p role="status">{t("loading")}</p>}
      {sites.isError && <Notice tone="danger">{t("traffic.failed")}</Notice>}
      {sites.data?.length === 0 && (
        <p className="text-muted">{t("traffic.empty")}</p>
      )}
      {sites.data?.map((site) => {
        const traffic = site.traffic;
        if (!traffic) return null;
        const limit = traffic.limitBytes;
        const near =
          limit !== null &&
          Number(limit) > 0 &&
          Number(traffic.usedBytes) / Number(limit) >= nearLimit;
        return (
          <div key={site.id} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate font-semibold">{site.name}</p>
              <p className="shrink-0 text-small text-muted">
                {limit === null
                  ? t("traffic.usedOnly", {
                      used: formatBytes(traffic.usedBytes, locale),
                    })
                  : t("traffic.used", {
                      used: formatBytes(traffic.usedBytes, locale),
                      limit: formatBytes(limit, locale),
                    })}
              </p>
            </div>
            {limit !== null && (
              <Progress
                label={t("traffic.label", { site: site.name })}
                value={Number(traffic.usedBytes)}
                max={Number(limit)}
              />
            )}
            {near && <p className="text-small">{t("traffic.warning")}</p>}
          </div>
        );
      })}
    </Card>
  );
}

/** Account storage: the same file is not counted again across versions. */
export function StorageCard() {
  const t = useTranslations("usage");
  const locale = useLocale();
  const storage = useStorage();
  return (
    <Card padded className="flex flex-col gap-4">
      <div>
        <h2>{t("storage.title")}</h2>
        <p className="text-small text-muted">{t("storage.description")}</p>
      </div>
      {storage.isPending && <p role="status">{t("loading")}</p>}
      {storage.isError && <Notice tone="danger">{t("storage.failed")}</Notice>}
      {storage.data && (
        <>
          <p className="flex items-baseline gap-2">
            <span className="text-[32px] font-semibold leading-tight">
              {formatBytes(storage.data.usedBytes, locale)}
            </span>
            <span className="text-muted">
              {t("storage.of", {
                total: formatBytes(storage.data.totalBytes, locale),
              })}
            </span>
          </p>
          <Progress
            label={t("storage.label")}
            value={Number(storage.data.usedBytes)}
            max={Number(storage.data.totalBytes)}
          />
          <p className="text-small text-muted">{t("storage.note")}</p>
        </>
      )}
    </Card>
  );
}
