"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type {
  SiteCatalogEntry,
  UsageReportQuery,
} from "@codomain/contracts/sites";
import { createPanelApi } from "../../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Usage",
    back: "Back to account",
    scope: "Site or account",
    account: "All sites",
    period: "Period",
    hour: "Hourly",
    day: "Daily",
    month: "Monthly",
    surface: "Surface",
    all: "All surfaces",
    live: "Live",
    draft: "Draft",
    preview: "Preview",
    from: "From (UTC)",
    until: "Before (UTC, exclusive)",
    apply: "Show report",
    loading: "Loading usage…",
    failed: "Usage could not be loaded. Try again.",
    sitesFailed: "The site list could not be loaded.",
    invalid: "Choose an end date after the start date.",
    refreshed: "Last refreshed (UTC)",
    pending: "The first report has not been published yet.",
    empty: "No usage for these filters.",
    notices: "Traffic quota notices for the current UTC month",
    pool: "Account traffic pool",
    site: "Site traffic quota",
    reached: (threshold: string) => `reached ${threshold}`,
    requests: "Requests",
    pageViews: "Page views",
    bytes: "Confirmed bytes",
    totals: "Totals for these filters",
    start: "Period start (UTC)",
  },
  tr: {
    title: "Kullanım",
    back: "Hesaba dön",
    scope: "Site veya hesap",
    account: "Tüm siteler",
    period: "Dönem",
    hour: "Saatlik",
    day: "Günlük",
    month: "Aylık",
    surface: "Yayın yüzeyi",
    all: "Tüm yüzeyler",
    live: "Canlı",
    draft: "Taslak",
    preview: "Önizleme",
    from: "Başlangıç (UTC)",
    until: "Bitiş (UTC, hariç)",
    apply: "Raporu göster",
    loading: "Kullanım yükleniyor…",
    failed: "Kullanım yüklenemedi. Tekrar dene.",
    sitesFailed: "Site listesi yüklenemedi.",
    invalid: "Başlangıçtan sonraki bir bitiş tarihi seç.",
    refreshed: "Son yenileme (UTC)",
    pending: "İlk rapor henüz yayımlanmadı.",
    empty: "Bu filtrelere uyan kullanım yok.",
    notices: "Geçerli UTC ayının trafik kotası bildirimleri",
    pool: "Hesap trafik havuzu",
    site: "Site trafik kotası",
    reached: (threshold: string) => `${threshold} eşiğine ulaştı`,
    requests: "İstekler",
    pageViews: "Sayfa görüntülemeleri",
    bytes: "Doğrulanmış bayt",
    totals: "Bu filtrelerin toplamı",
    start: "Dönem başlangıcı (UTC)",
  },
} as const;
type Language = keyof typeof copy;
type Filters = Pick<UsageReportQuery, "period" | "from" | "until"> & {
  siteId: string;
  surface: NonNullable<UsageReportQuery["surface"]> | "";
};
function initialFilters(): Filters {
  const until = new Date();
  until.setUTCDate(until.getUTCDate() + 1);
  const from = new Date(until);
  from.setUTCDate(from.getUTCDate() - 7);
  return {
    siteId: "",
    period: "day",
    surface: "",
    from: from.toISOString().slice(0, 10),
    until: until.toISOString().slice(0, 10),
  };
}
function reportQuery({ siteId, period, surface, from, until }: Filters) {
  return {
    period,
    from: `${from}T00:00:00Z`,
    until: `${until}T00:00:00Z`,
    ...(siteId && { siteId }),
    ...(surface && { surface }),
  } satisfies UsageReportQuery;
}
const loadReport = (
  query: ReturnType<typeof reportQuery>,
  signal: AbortSignal,
) => api.GET("/api/v1/account/usage", { params: { query }, signal });
type Report = NonNullable<Awaited<ReturnType<typeof loadReport>>["data"]>;

export default function UsagePage() {
  const [language, setLanguage] = useState<Language>("en");
  const [sites, setSites] = useState<SiteCatalogEntry[]>([]);
  const [sitesFailed, setSitesFailed] = useState(false);
  const [filters, setFilters] = useState(initialFilters);
  const [query, setQuery] = useState(() => reportQuery(filters));
  const [report, setReport] = useState<Report>();
  const [failed, setFailed] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const text = copy[language];

  useEffect(() => {
    const controller = new AbortController();
    void api
      .GET("/api/v1/sites/lifecycle", { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (data)
          setSites(
            data.filter(
              ({ state }) => state === "online" || state === "offline",
            ),
          );
        else setSitesFailed(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSitesFailed(true);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void loadReport(query, controller.signal)
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (data) setReport(data);
        else setFailed(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [query]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!filters.from || !filters.until || filters.from >= filters.until) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setFailed(false);
    setReport(undefined);
    setQuery(reportQuery(filters));
  }
  const number = (value: string) => BigInt(value).toLocaleString(language);

  return (
    <main lang={language}>
      <Link href="/account">{text.back}</Link>
      <h1>{text.title}</h1>
      <select
        aria-label="Language / Dil"
        value={language}
        onChange={(event) =>
          setLanguage(event.target.value === "tr" ? "tr" : "en")
        }
      >
        <option value="en">English</option>
        <option value="tr">Türkçe</option>
      </select>
      <form onSubmit={submit}>
        <label>
          {text.scope}{" "}
          <select
            value={filters.siteId}
            onChange={(event) =>
              setFilters({ ...filters, siteId: event.target.value })
            }
          >
            <option value="">{text.account}</option>
            {sites.map((site) => (
              <option value={site.id} key={site.id}>
                {site.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text.period}{" "}
          <select
            value={filters.period}
            onChange={(event) =>
              setFilters({
                ...filters,
                period: event.target.value as Filters["period"],
              })
            }
          >
            {(["hour", "day", "month"] as const).map((period) => (
              <option value={period} key={period}>
                {text[period]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text.surface}{" "}
          <select
            value={filters.surface}
            onChange={(event) =>
              setFilters({
                ...filters,
                surface: event.target.value as Filters["surface"],
              })
            }
          >
            <option value="">{text.all}</option>
            {(["live", "draft", "preview"] as const).map((surface) => (
              <option value={surface} key={surface}>
                {text[surface]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text.from}{" "}
          <input
            type="date"
            required
            value={filters.from}
            onChange={(event) =>
              setFilters({ ...filters, from: event.target.value })
            }
          />
        </label>
        <label>
          {text.until}{" "}
          <input
            type="date"
            required
            value={filters.until}
            onChange={(event) =>
              setFilters({ ...filters, until: event.target.value })
            }
          />
        </label>
        <button type="submit">{text.apply}</button>
      </form>
      {sitesFailed && <p role="alert">{text.sitesFailed}</p>}
      {invalid && <p role="alert">{text.invalid}</p>}
      {failed && <p role="alert">{text.failed}</p>}
      {!report && !failed && <p role="status">{text.loading}</p>}
      {report && report.trafficNotices.length > 0 && (
        <section aria-label={text.notices}>
          <h2>{text.notices}</h2>
          <ul>
            {report.trafficNotices.map((notice) => {
              const site = sites.find(({ id }) => id === notice.siteId);
              const scope =
                notice.scope === "pool" ? text.pool : (site?.name ?? text.site);
              const threshold = new Intl.NumberFormat(language, {
                style: "percent",
              }).format(notice.threshold / 100);
              return (
                <li
                  key={`${notice.scope}:${notice.siteId}:${notice.month}:${notice.threshold}`}
                >
                  {scope}: {text.reached(threshold)} ({number(notice.usedBytes)}{" "}
                  / {number(notice.limitBytes)})
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {report && (
        <section aria-label={text.totals}>
          {report.refreshedAt ? (
            <p>
              {text.refreshed}:{" "}
              <time dateTime={report.refreshedAt}>{report.refreshedAt}</time>
            </p>
          ) : (
            <p>{text.pending}</p>
          )}
          <dl>
            <dt>{text.requests}</dt>
            <dd>{number(report.totals.requests)}</dd>
            <dt>{text.pageViews}</dt>
            <dd>{number(report.totals.pageViews)}</dd>
            <dt>{text.bytes}</dt>
            <dd>{number(report.totals.confirmedBytes)}</dd>
          </dl>
          {report.buckets.length ? (
            <table>
              <thead>
                <tr>
                  <th scope="col">{text.start}</th>
                  <th scope="col">{text.surface}</th>
                  <th scope="col">{text.requests}</th>
                  <th scope="col">{text.pageViews}</th>
                  <th scope="col">{text.bytes}</th>
                </tr>
              </thead>
              <tbody>
                {report.buckets.map((bucket) => (
                  <tr key={`${bucket.start}:${bucket.surface}`}>
                    <th scope="row">
                      <time dateTime={bucket.start}>{bucket.start}</time>
                    </th>
                    <td>{text[bucket.surface]}</td>
                    <td>{number(bucket.requests)}</td>
                    <td>{number(bucket.pageViews)}</td>
                    <td>{number(bucket.confirmedBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            report.refreshedAt && <p>{text.empty}</p>
          )}
        </section>
      )}
    </main>
  );
}
