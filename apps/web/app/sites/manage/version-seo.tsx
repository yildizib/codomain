import {
  compareSeoReports,
  seoFindingLabel,
  seoFindingRemedy,
  type SeoStatus,
} from "@codomain/contracts/seo";
import type { SiteVersionList } from "@codomain/contracts/sites";
import { useRef, useState } from "react";
import { createPanelApi } from "../../../src/api-client";

const api = createPanelApi();
const route = "/api/v1/sites/{siteId}/versions/{versionId}/seo";
const copy = {
  en: {
    title: "Technical SEO",
    version: "Version to analyze",
    baseline: "Compare with",
    none: "No comparison",
    read: "Read or refresh reports",
    analyze: "Queue analysis",
    failed: "Could not load the SEO report. Try again.",
    score: "Score",
    difference: "Score change",
    unknown: "Not evaluated",
    routes: "Unevaluated SPA routes",
    line: "Line",
    impact: "Criterion points available",
    status: {
      "not-analyzed": "Analysis has not been requested.",
      pending: "Analysis queued.",
      running: "Analysis running.",
      completed: "Analysis complete.",
      failed: "Analysis failed. You can request it again.",
    },
    outcome: {
      critical: "Critical",
      high: "High",
      medium: "Medium",
      suggestion: "Suggestion",
      pass: "Pass",
      unevaluated: "Unevaluated",
    },
  },
  tr: {
    title: "Teknik SEO",
    version: "İncelenecek sürüm",
    baseline: "Karşılaştırılacak sürüm",
    none: "Karşılaştırma yok",
    read: "Raporları oku veya yenile",
    analyze: "Analizi sıraya al",
    failed: "SEO raporu yüklenemedi. Yeniden deneyin.",
    score: "Puan",
    difference: "Puan farkı",
    unknown: "Değerlendirilmedi",
    routes: "Değerlendirilemeyen SPA rotaları",
    line: "Satır",
    impact: "Ölçütün toplam puanı",
    status: {
      "not-analyzed": "Henüz analiz istenmedi.",
      pending: "Analiz sırada.",
      running: "Analiz yürütülüyor.",
      completed: "Analiz tamamlandı.",
      failed: "Analiz başarısız oldu. Yeniden isteyebilirsiniz.",
    },
    outcome: {
      critical: "Kritik",
      high: "Yüksek",
      medium: "Orta",
      suggestion: "Öneri",
      pass: "Başarılı",
      unevaluated: "Değerlendirilmedi",
    },
  },
} as const;

export function VersionSeo({
  siteId,
  versions,
  language,
}: {
  siteId: string;
  versions: SiteVersionList;
  language: keyof typeof copy;
}) {
  const text = copy[language];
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
  if (!versionId) return null;
  const current = reports[versionId];
  const baseline = baselineId ? reports[baselineId] : undefined;
  const difference = compareSeoReports(current?.report, baseline?.report);
  const score = (value: number | null) =>
    value === null ? text.unknown : `${value}/100`;
  const delta = new Intl.NumberFormat(language, { signDisplay: "exceptZero" });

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
  return (
    <fieldset disabled={busy}>
      <legend>{text.title}</legend>
      <label>
        {text.version}{" "}
        <select
          value={versionId}
          onChange={(event) => setSelection(event.currentTarget.value)}
        >
          {retained.map(({ id, number }) => (
            <option value={id} key={id}>
              V{number}
            </option>
          ))}
        </select>
      </label>
      <label>
        {text.baseline}{" "}
        <select
          value={baselineId ?? ""}
          onChange={(event) => setComparison(event.currentTarget.value)}
        >
          <option value="">{text.none}</option>
          {retained
            .filter(({ id }) => id !== versionId)
            .map(({ id, number }) => (
              <option value={id} key={id}>
                V{number}
              </option>
            ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() =>
          void run(() =>
            Promise.all([
              read(versionId),
              ...(baselineId ? [read(baselineId)] : []),
            ]),
          )
        }
      >
        {text.read}
      </button>
      <button type="button" onClick={() => void run(() => queue(versionId))}>
        {text.analyze}
      </button>
      <div aria-live="polite">
        {failed && <p>{text.failed}</p>}
        {current && <p>{text.status[current.status]}</p>}
        {baseline && (
          <p>
            {text.baseline}: {text.status[baseline.status]}
          </p>
        )}
        {current?.report && (
          <p>
            {text.score}: {score(current.report.score)}
          </p>
        )}
        {baseline?.report && (
          <p>
            {text.baseline}: {score(baseline.report.score)}
          </p>
        )}
        {difference && (
          <p>
            {text.difference}: {delta.format(difference.overall)}
          </p>
        )}
      </div>
      {!!current?.report?.unevaluatedRoutes.length && (
        <p>
          {text.routes}: {current.report.unevaluatedRoutes.join(", ")}
        </p>
      )}
      {current?.report?.pages.map((page) => {
        const change = difference?.pages.find(({ path }) => path === page.path);
        return (
          <details key={page.path}>
            <summary>
              {page.path} · {score(page.score)}
              {change && ` · ${delta.format(change.change)}`}
            </summary>
            <ul>
              {page.findings.map((finding, index) => (
                <li key={`${finding.code}:${index}`}>
                  {text.outcome[finding.outcome]}:{" "}
                  {seoFindingLabel(finding.code, language)}
                  {finding.reference && ` · ${finding.reference}`}
                  {finding.line && ` · ${text.line} ${finding.line}`}
                  {finding.outcome !== "pass" &&
                    ` · ${seoFindingRemedy(finding.code, language)}`}
                  {finding.pointsAtStake > 0 &&
                    ` · ${text.impact}: ${finding.pointsAtStake}`}
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </fieldset>
  );
}
