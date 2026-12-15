"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const loadSites = (signal: AbortSignal) =>
  api.GET("/api/v1/sites/lifecycle", { signal });
const loadJobs = (signal: AbortSignal) =>
  api.GET("/api/v1/account/mcp-operations", { signal });
type Sites = NonNullable<Awaited<ReturnType<typeof loadSites>>["data"]>;
type Jobs = NonNullable<Awaited<ReturnType<typeof loadJobs>>["data"]>;

const copy = {
  en: {
    title: "Overview",
    sites: "Sites",
    manage: "Manage sites",
    jobs: "Assistant jobs",
    operations: "View assistant activity",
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
}: {
  language: keyof typeof copy;
}) {
  const text = copy[language];
  const [sites, setSites] = useState<Sites | null>();
  const [jobs, setJobs] = useState<Jobs | null>();

  useEffect(() => {
    const request = new AbortController();
    function ifActive<T>(save: (value: T) => void) {
      return (value: T) => {
        if (!request.signal.aborted) save(value);
      };
    }
    const saveSites = ifActive(setSites);
    const saveJobs = ifActive(setJobs);
    void loadSites(request.signal).then(
      ({ data }) => saveSites(data ?? null),
      () => saveSites(null),
    );
    void loadJobs(request.signal).then(
      ({ data }) => saveJobs(data ?? null),
      () => saveJobs(null),
    );
    return () => request.abort();
  }, []);

  return (
    <section aria-labelledby="customer-overview">
      <h2 id="customer-overview">{text.title}</h2>
      {(sites === undefined || jobs === undefined) && (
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
    </section>
  );
}
