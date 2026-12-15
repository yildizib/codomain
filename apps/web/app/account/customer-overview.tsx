"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPanelApi } from "../../src/api-client";
import { recentUsageWindow } from "../../src/recent-usage";

const api = createPanelApi();
const loadSites = (signal: AbortSignal) =>
  api.GET("/api/v1/sites/lifecycle", { signal });
const loadJobs = (signal: AbortSignal) =>
  api.GET("/api/v1/account/mcp-operations", { signal });
function loadUsage(signal: AbortSignal) {
  const { from, until } = recentUsageWindow();
  return api.GET("/api/v1/account/usage", {
    params: {
      query: {
        period: "day",
        from: `${from}T00:00:00Z`,
        until: `${until}T00:00:00Z`,
      },
    },
    signal,
  });
}
type Sites = NonNullable<Awaited<ReturnType<typeof loadSites>>["data"]>;
type Jobs = NonNullable<Awaited<ReturnType<typeof loadJobs>>["data"]>;
type Usage = NonNullable<Awaited<ReturnType<typeof loadUsage>>["data"]>;

const copy = {
  en: {
    title: "Overview",
    sites: "Sites",
    manage: "Manage sites",
    jobs: "Assistant jobs",
    operations: "View assistant activity",
    usage: "Usage over the last seven UTC days",
    analytics: "View usage details",
    traffic: "Confirmed bytes",
    warnings: "Traffic quota notices this UTC month",
    usageUnavailable: "Usage is temporarily unavailable.",
    loading: "Loading overview…",
    sitesUnavailable: "Site status is temporarily unavailable.",
    jobsUnavailable: "Job status is temporarily unavailable.",
    online: "Online",
    offline: "Offline",
    active: "Pending or running",
    failed: "Failed in recent activity",
  },
  tr: {
    title: "Genel bakış",
    sites: "Siteler",
    manage: "Siteleri yönet",
    jobs: "Asistan işleri",
    operations: "Asistan etkinliğini görüntüle",
    usage: "Son yedi UTC günündeki kullanım",
    analytics: "Kullanım ayrıntılarını görüntüle",
    traffic: "Doğrulanmış bayt",
    warnings: "Bu UTC ayındaki trafik kotası bildirimleri",
    usageUnavailable: "Kullanım bilgisine şu anda ulaşılamıyor.",
    loading: "Genel bakış yükleniyor…",
    sitesUnavailable: "Site durumuna şu anda ulaşılamıyor.",
    jobsUnavailable: "İş durumuna şu anda ulaşılamıyor.",
    online: "Yayında",
    offline: "Yayın dışı",
    active: "Bekleyen veya çalışan",
    failed: "Son etkinliklerde başarısız",
  },
} as const;

export function CustomerOverview({
  language,
  refresh,
}: {
  language: keyof typeof copy;
  refresh: number;
}) {
  const text = copy[language];
  const [sites, setSites] = useState<Sites | null>();
  const [jobs, setJobs] = useState<Jobs | null>();
  const [usage, setUsage] = useState<Usage | null>();

  useEffect(() => {
    const request = new AbortController();
    function ifActive<T>(save: (value: T) => void) {
      return (value: T) => {
        if (!request.signal.aborted) save(value);
      };
    }
    const saveSites = ifActive(setSites);
    const saveJobs = ifActive(setJobs);
    const saveUsage = ifActive(setUsage);
    void loadSites(request.signal).then(
      ({ data }) => saveSites(data ?? null),
      () => saveSites(null),
    );
    void loadJobs(request.signal).then(
      ({ data }) => saveJobs(data ?? null),
      () => saveJobs(null),
    );
    void loadUsage(request.signal).then(
      ({ data }) => saveUsage(data ?? null),
      () => saveUsage(null),
    );
    return () => request.abort();
  }, [refresh]);

  return (
    <section className="customer-overview" aria-labelledby="customer-overview">
      <h2 id="customer-overview">{text.title}</h2>
      {(sites === undefined || jobs === undefined || usage === undefined) && (
        <p role="status">{text.loading}</p>
      )}
      <h3>{text.sites}</h3>
      {sites === null && <p role="status">{text.sitesUnavailable}</p>}
      {sites && (
        <dl>
          <dt>{text.online}</dt>
          <dd>{sites.filter(({ state }) => state === "online").length}</dd>
          <dt>{text.offline}</dt>
          <dd>{sites.filter(({ state }) => state === "offline").length}</dd>
        </dl>
      )}
      <Link href="/sites/manage">{text.manage}</Link>
      <h3>{text.jobs}</h3>
      {jobs === null && <p role="status">{text.jobsUnavailable}</p>}
      {jobs && (
        <dl>
          <dt>{text.active}</dt>
          <dd>
            {
              jobs.filter(
                ({ status }) => status === "pending" || status === "running",
              ).length
            }
          </dd>
          <dt>{text.failed}</dt>
          <dd>{jobs.filter(({ status }) => status === "failed").length}</dd>
        </dl>
      )}
      <Link href="/account/assistants">{text.operations}</Link>
      <h3>{text.usage}</h3>
      {usage === null && <p role="status">{text.usageUnavailable}</p>}
      {usage && (
        <dl>
          <dt>{text.traffic}</dt>
          <dd>
            {new Intl.NumberFormat(language).format(
              BigInt(usage.totals.confirmedBytes),
            )}
          </dd>
          <dt>{text.warnings}</dt>
          <dd>{usage.trafficNotices.length}</dd>
        </dl>
      )}
      <Link href="/account/usage">{text.analytics}</Link>
    </section>
  );
}
