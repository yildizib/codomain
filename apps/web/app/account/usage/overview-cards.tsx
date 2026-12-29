"use client";

import { useLocale, useTranslations } from "next-intl";
import { Card } from "../../../src/components/ui/card";
import { Notice } from "../../../src/components/ui/notice";
import { Progress } from "../../../src/components/ui/progress";
import { formatBytes } from "./format-bytes";
import { useSites, useStorage } from "./queries";

const nearLimit = 0.8;

/** Traffic per site this month. */
export function TrafficCard() {
  const t = useTranslations("usage");
  const locale = useLocale();
  const sites = useSites();
  return (
    <Card padded className="flex flex-col gap-4">
      <h2>{t("traffic.title")}</h2>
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
            {near && (
              <p className="text-small text-danger">{t("traffic.warning")}</p>
            )}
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
      <h2>{t("storage.title")}</h2>
      {storage.isPending && <p role="status">{t("loading")}</p>}
      {storage.isError && <Notice tone="danger">{t("storage.failed")}</Notice>}
      {storage.data && (
        <>
          <p className="text-[22px] font-semibold">
            {t("storage.used", {
              used: formatBytes(storage.data.usedBytes, locale),
              total: formatBytes(storage.data.totalBytes, locale),
            })}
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
