"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import type { UsageReportQuery } from "@codomain/contracts/sites";
import { Button } from "../../../src/components/ui/button";
import { Card } from "../../../src/components/ui/card";
import { Field } from "../../../src/components/ui/field";
import { Input } from "../../../src/components/ui/input";
import { Notice } from "../../../src/components/ui/notice";
import { Select } from "../../../src/components/ui/select";
import { recentUsageWindow } from "../../../src/recent-usage";
import { formatBytes } from "../../../src/format-bytes";
import { reportQuery, useSites, useUsageReport } from "./queries";

type Range = "7" | "30" | "custom";
type Period = UsageReportQuery["period"];
type Surface = "" | "live" | "draft" | "preview";

function windowFor(range: "7" | "30") {
  const { from, until } = recentUsageWindow();
  if (range === "7") return { from, until };
  const start = new Date(`${until}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 30);
  return { from: start.toISOString().slice(0, 10), until };
}

/** Visits to the sites: filters, a chart and a table as its text version. */
export function Visits() {
  const t = useTranslations("usage.visits");
  const tn = useTranslations("usage.notices");
  const locale = useLocale();
  const sites = useSites();
  const [siteId, setSiteId] = useState("");
  const [range, setRange] = useState<Range>("7");
  const [period, setPeriod] = useState<Period>("day");
  const [surface, setSurface] = useState<Surface>("");
  const [custom, setCustom] = useState(() => windowFor("7"));
  const dates = range === "custom" ? custom : windowFor(range);
  const invalid = !dates.from || !dates.until || dates.from >= dates.until;
  const query = invalid
    ? undefined
    : reportQuery({ period, ...dates, siteId, surface });
  const report = useUsageReport(query);

  const number = (value: string | number) =>
    BigInt(value).toLocaleString(locale);
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      ...(period === "hour" ? { timeStyle: "short" as const } : {}),
      timeZone: "UTC",
    }).format(new Date(value));

  const points = useMemo(() => {
    const sums = new Map<string, number>();
    for (const bucket of report.data?.buckets ?? [])
      sums.set(
        bucket.start,
        (sums.get(bucket.start) ?? 0) + Number(bucket.pageViews),
      );
    return [...sums]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([start, views]) => ({ start, views }));
  }, [report.data]);
  const peak = points.reduce((best, point) => Math.max(best, point.views), 0);
  const first = points[0];
  const last = points.at(-1);

  return (
    <Card padded className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 desk:flex-row desk:items-center desk:justify-between">
        <h2>{t("title")}</h2>
        <div className="grid grid-cols-2 gap-3 desk:flex">
          <Select
            aria-label={t("site")}
            className="w-full min-w-0 desk:w-auto"
            value={siteId}
            onChange={(event) => setSiteId(event.target.value)}
          >
            <option value="">{t("allSites")}</option>
            {sites.data?.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label={t("range")}
            className="w-full min-w-0 desk:w-auto"
            value={range}
            onChange={(event) => {
              const next = event.target.value;
              if (next === "7" || next === "30" || next === "custom")
                setRange(next);
            }}
          >
            <option value="7">{t("days7")}</option>
            <option value="30">{t("days30")}</option>
            <option value="custom">{t("custom")}</option>
          </Select>
        </div>
      </div>
      {sites.isError && <Notice tone="danger">{t("sitesFailed")}</Notice>}
      <details>
        <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-semibold text-primary">
          {t("more")}
        </summary>
        <div className="grid grid-cols-1 gap-4 pb-3 pt-2 desk:grid-cols-2">
          <Field label={t("surface")}>
            <Select
              value={surface}
              onChange={(event) => {
                const next = event.target.value;
                if (
                  next === "" ||
                  next === "live" ||
                  next === "draft" ||
                  next === "preview"
                )
                  setSurface(next);
              }}
            >
              <option value="">{t("surfaceAll")}</option>
              <option value="live">{t("surfaceLive")}</option>
              <option value="draft">{t("surfaceDraft")}</option>
              <option value="preview">{t("surfacePreview")}</option>
            </Select>
          </Field>
          <Field label={t("period")}>
            <Select
              value={period}
              onChange={(event) => {
                const next = event.target.value;
                if (next === "hour" || next === "day" || next === "month")
                  setPeriod(next);
              }}
            >
              <option value="hour">{t("periodHour")}</option>
              <option value="day">{t("periodDay")}</option>
              <option value="month">{t("periodMonth")}</option>
            </Select>
          </Field>
          {range === "custom" && (
            <>
              <Field label={t("from")}>
                <Input
                  type="date"
                  required
                  value={custom.from}
                  onChange={(event) =>
                    setCustom({ ...custom, from: event.target.value })
                  }
                />
              </Field>
              <Field label={t("until")}>
                <Input
                  type="date"
                  required
                  value={custom.until}
                  onChange={(event) =>
                    setCustom({ ...custom, until: event.target.value })
                  }
                />
              </Field>
            </>
          )}
        </div>
      </details>
      {invalid && <Notice tone="danger">{t("invalid")}</Notice>}
      {report.isPending && !invalid && <p role="status">{t("loading")}</p>}
      {report.isError && (
        <Notice tone="danger">
          {t("failed")}{" "}
          <Button variant="link" onClick={() => void report.refetch()}>
            {t("retry")}
          </Button>
        </Notice>
      )}
      {report.data && report.data.trafficNotices.length > 0 && (
        <Notice tone="info">
          <p className="font-semibold">{tn("title")}</p>
          <ul>
            {report.data.trafficNotices.map((notice) => {
              const site = sites.data?.find(({ id }) => id === notice.siteId);
              return (
                <li
                  key={`${notice.scope}:${notice.siteId}:${notice.month}:${notice.threshold}`}
                >
                  {tn("reached", {
                    scope:
                      notice.scope === "pool"
                        ? tn("pool")
                        : (site?.name ?? tn("site")),
                    threshold: notice.threshold / 100,
                  })}{" "}
                  (
                  {tn("amount", {
                    used: formatBytes(notice.usedBytes, locale),
                    limit: formatBytes(notice.limitBytes, locale),
                  })}
                  )
                </li>
              );
            })}
          </ul>
        </Notice>
      )}
      {report.data && (
        <>
          <dl className="flex flex-wrap gap-x-10 gap-y-4">
            <div className="flex flex-col-reverse">
              <dt className="text-small text-muted">{t("pageViews")}</dt>
              <dd className="text-[28px] font-semibold leading-tight">
                {number(report.data.totals.pageViews)}
              </dd>
            </div>
            <div className="flex flex-col-reverse">
              <dt className="text-small text-muted">{t("requests")}</dt>
              <dd className="text-[28px] font-semibold leading-tight">
                {number(report.data.totals.requests)}
              </dd>
            </div>
          </dl>
          {points.length > 0 && first && last ? (
            <>
              <p className="text-small text-muted">
                {t(`peak.${period}`, { count: peak })}
              </p>
              <div
                role="img"
                aria-label={t("chartSummary", {
                  from: date(first.start),
                  to: date(last.start),
                })}
                className="h-[180px] w-full"
              >
                <ResponsiveContainer width="100%" height="100%">
                  {/* The table below gives the same data to keyboards and readers. */}
                  <BarChart data={points} accessibilityLayer={false}>
                    <XAxis dataKey="start" hide />
                    <Tooltip
                      formatter={(value) => [
                        number(Number(value)),
                        t(`chart.${period}`),
                      ]}
                      labelFormatter={(label) => date(String(label))}
                    />
                    <Bar
                      dataKey="views"
                      fill="var(--color-primary)"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex justify-between text-small text-muted">
                <time dateTime={first.start}>{date(first.start)}</time>
                <time dateTime={last.start}>{date(last.start)}</time>
              </div>
            </>
          ) : (
            report.data.refreshedAt && (
              <p className="text-muted">{t("empty")}</p>
            )
          )}
          {report.data.buckets.length > 0 && (
            // A table ignores the one-pixel width of `sr-only`, so its box hides it.
            <div className="sr-only">
              <table>
                <caption>{t("table")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("start")}</th>
                    <th scope="col">{t("surface")}</th>
                    <th scope="col">{t("requests")}</th>
                    <th scope="col">{t("pageViews")}</th>
                    <th scope="col">{t("bytes")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.data.buckets.map((bucket) => (
                    <tr key={`${bucket.start}:${bucket.surface}`}>
                      <th scope="row">
                        <time dateTime={bucket.start}>
                          {date(bucket.start)}
                        </time>
                      </th>
                      <td>
                        {bucket.surface === "live"
                          ? t("surfaceLive")
                          : bucket.surface === "draft"
                            ? t("surfaceDraft")
                            : t("surfacePreview")}
                      </td>
                      <td>{number(bucket.requests)}</td>
                      <td>{number(bucket.pageViews)}</td>
                      <td>{number(bucket.confirmedBytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-small text-muted">
            {report.data.refreshedAt
              ? t("refreshed", {
                  time: new Intl.DateTimeFormat(locale, {
                    timeStyle: "short",
                    timeZone: "UTC",
                  }).format(new Date(report.data.refreshedAt)),
                })
              : t("pending")}
          </p>
        </>
      )}
    </Card>
  );
}
