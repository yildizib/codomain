"use client";

import {
  compareSeoReports,
  seoFindingLabel,
  seoFindingRemedy,
  type SeoStatus,
} from "@codomain/contracts/seo";
import type { SiteVersionList } from "@codomain/contracts/sites";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../src/components/ui/button";
import { Field } from "../../../src/components/ui/field";
import { List } from "../../../src/components/ui/list";
import { Notice } from "../../../src/components/ui/notice";
import { Select } from "../../../src/components/ui/select";
import { api } from "./use-site-api";

const route = "/api/v1/sites/{siteId}/versions/{versionId}/seo";

/** Technical SEO reports per saved version, with an optional comparison. */
export function SeoTab({
  siteId,
  versions,
}: {
  siteId: string;
  versions: SiteVersionList;
}) {
  const t = useTranslations("site-detail");
  const locale = useLocale();
  const language = locale === "tr" ? "tr" : "en";
  const [selection, setSelection] = useState("");
  const [comparison, setComparison] = useState("");
  const [reports, setReports] = useState<Record<string, SeoStatus>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const retry = useRef<{ versionId: string; key: string } | undefined>(
    undefined,
  );
  const retained = versions.filter((version) => !version.trashExpiresAt);
  const versionId =
    retained.find(({ id }) => id === selection)?.id ?? retained[0]?.id;
  const baselineId = retained.find(
    ({ id }) => id === comparison && id !== versionId,
  )?.id;

  async function read(id: string) {
    const { data } = await api.GET(route, {
      params: { path: { siteId, versionId: id } },
    });
    if (!data) throw new Error("SEO report unavailable.");
    setReports((previous) => ({ ...previous, [id]: data }));
  }
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const readSelected = () =>
    Promise.all([
      ...(versionId ? [read(versionId)] : []),
      ...(baselineId ? [read(baselineId)] : []),
    ]);
  useEffect(() => {
    if (!versionId) return;
    let ignore = false;
    void (async () => {
      try {
        const ids = [versionId, ...(baselineId ? [baselineId] : [])];
        const results = await Promise.all(
          ids.map(async (id) => {
            const { data } = await api.GET(route, {
              params: { path: { siteId, versionId: id } },
            });
            if (!data) throw new Error("SEO report unavailable.");
            return [id, data] as const;
          }),
        );
        if (!ignore)
          setReports((previous) => ({
            ...previous,
            ...Object.fromEntries(results),
          }));
      } catch {
        if (!ignore) setFailed(true);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [siteId, versionId, baselineId]);

  async function queue(id: string) {
    const { data: session } = await api.GET("/api/v1/account/session");
    if (!session?.verified) throw new Error("Session unavailable.");
    if (retry.current?.versionId !== id)
      retry.current = { versionId: id, key: crypto.randomUUID() };
    const { data, response } = await api.POST(route, {
      params: {
        path: { siteId, versionId: id },
        header: { "Idempotency-Key": retry.current.key },
      },
      headers: { "X-CSRF-Token": session.csrfToken },
      body: { action: "analyze" },
    });
    if (response.status < 500) retry.current = undefined;
    if (!data) throw new Error("Could not request SEO analysis.");
    await read(id);
  }

  if (!versionId) return <p className="text-muted">{t("seo.noVersions")}</p>;
  const current = reports[versionId];
  const baseline = baselineId ? reports[baselineId] : undefined;
  const difference = compareSeoReports(current?.report, baseline?.report);
  const number = retained.find(({ id }) => id === versionId)?.number ?? 0;
  const delta = new Intl.NumberFormat(language, { signDisplay: "exceptZero" });
  const score = (value: number | null) =>
    value === null ? t("seo.unknown") : `${value}/100`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("seo.version")} className="min-w-40 flex-1">
          <Select
            value={versionId}
            disabled={busy}
            onChange={(event) => setSelection(event.currentTarget.value)}
          >
            {retained.map(({ id, number: n }) => (
              <option value={id} key={id}>
                V{n}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("seo.baseline")} className="min-w-40 flex-1">
          <Select
            value={baselineId ?? ""}
            disabled={busy}
            onChange={(event) => setComparison(event.currentTarget.value)}
          >
            <option value="">{t("seo.none")}</option>
            {retained
              .filter(({ id }) => id !== versionId)
              .map(({ id, number: n }) => (
                <option value={id} key={id}>
                  V{n}
                </option>
              ))}
          </Select>
        </Field>
        <Button disabled={busy} onClick={() => void run(readSelected)}>
          {t("seo.read")}
        </Button>
        <Button
          disabled={busy}
          onClick={() => void run(() => queue(versionId))}
        >
          {t("seo.analyze")}
        </Button>
      </div>
      <div aria-live="polite" className="flex flex-col gap-3">
        {failed && <Notice tone="danger">{t("seo.failed")}</Notice>}
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <div className="flex flex-col gap-1">
            <p className="text-[56px] leading-none font-semibold tracking-[-0.04em]">
              {current?.report ? (current.report.score ?? "–") : "–"}
            </p>
            <p className="text-small text-muted">
              {t("seo.scoreOf", { number })}
            </p>
            <p className="sr-only">
              {t("seo.score")}: {score(current?.report?.score ?? null)}
            </p>
          </div>
          <div className="flex min-w-[min(100%,300px)] flex-1 flex-col gap-2">
            <p className="text-muted">{t("seo.note")}</p>
            {current ? (
              <p className="font-semibold">
                {t(`seo.status.${current.status}`)}
              </p>
            ) : (
              <p className="text-muted">{t("seo.empty")}</p>
            )}
            {baseline && (
              <p>
                {t("seo.baselineStatus")}: {t(`seo.status.${baseline.status}`)}
                {baseline.report && ` · ${score(baseline.report.score)}`}
              </p>
            )}
            {difference && (
              <p className="font-semibold">
                {t("seo.change")}: {delta.format(difference.overall)}
              </p>
            )}
          </div>
        </div>
      </div>
      {!!current?.report?.unevaluatedRoutes.length && (
        <p className="text-small text-muted">
          {t("seo.routes")}: {current.report.unevaluatedRoutes.join(", ")}
        </p>
      )}
      {!!current?.report?.pages.length && (
        <List>
          {current.report.pages.map((page) => {
            const change = difference?.pages.find(
              ({ path }) => path === page.path,
            );
            return (
              <li key={page.path} className="px-[18px] py-3.5 desk:px-6">
                <details>
                  <summary className="cursor-pointer font-semibold">
                    {page.path} · {score(page.score)}
                    {change && ` · ${delta.format(change.change)}`}
                  </summary>
                  <ul className="mt-3 flex flex-col gap-2">
                    {page.findings.map((finding, index) => (
                      <li
                        key={`${finding.code}:${index}`}
                        className="text-small"
                      >
                        <span className="font-semibold">
                          {t(`seo.outcome.${finding.outcome}`)}:
                        </span>{" "}
                        {seoFindingLabel(finding.code, language)}
                        {finding.reference && ` · ${finding.reference}`}
                        {finding.line && ` · ${t("seo.line")} ${finding.line}`}
                        {finding.outcome !== "pass" &&
                          ` · ${seoFindingRemedy(finding.code, language)}`}
                        {finding.pointsAtStake > 0 &&
                          ` · ${t("seo.impact")}: ${finding.pointsAtStake}`}
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </List>
      )}
    </div>
  );
}
