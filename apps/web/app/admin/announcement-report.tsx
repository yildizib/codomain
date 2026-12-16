"use client";

import { useState } from "react";
import type {
  AnnouncementDraft,
  AnnouncementManagement,
  AnnouncementReport as Report,
} from "@codomain/contracts/announcements";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    heading: "Published announcement",
    report: "Load delivery report",
    csv: "Download recipient report (CSV)",
    missing: "This announcement has not been scheduled.",
    failed:
      "The announcement request could not be completed. Reload the report and try again.",
    changed: (affected: number) =>
      `Action recorded. Affected records: ${affected}.`,
    version: "Dashboard version",
    language: "Language",
    readRate: "Read rate",
    metrics: {
      targets: "Targeted",
      dashboardDelivered: "Dashboard delivered",
      views: "Views",
      reads: "Reads",
      dismissals: "Dismissals",
      emailSent: "Email sent",
      emailFailed: "Email failed",
      emailPending: "Email pending",
      emailSkipped: "Email skipped",
    },
    actions: {
      "apply-version": "Apply this draft to the Dashboard",
      resurface: "Resurface Dashboard announcement",
      "mark-unread": "Mark announcement unread",
      "resend-email": "Resend email to eligible recipients",
    },
    languages: { en: "English", tr: "Turkish" },
  },
  tr: {
    heading: "Yayındaki duyuru",
    report: "Teslimat raporunu yükle",
    csv: "Alıcı raporunu indir (CSV)",
    missing: "Bu duyuru henüz zamanlanmadı.",
    failed:
      "Duyuru işlemi tamamlanamadı. Raporu yeniden yükleyip tekrar deneyin.",
    changed: (affected: number) =>
      `İşlem kaydedildi. Etkilenen kayıt: ${affected}.`,
    version: "Kontrol paneli sürümü",
    language: "Dil",
    readRate: "Okunma oranı",
    metrics: {
      targets: "Hedeflenen",
      dashboardDelivered: "Kontrol paneline iletilen",
      views: "Görüntüleme",
      reads: "Okunma",
      dismissals: "Kapatma",
      emailSent: "Gönderilen e-posta",
      emailFailed: "Başarısız e-posta",
      emailPending: "Bekleyen e-posta",
      emailSkipped: "Atlanan e-posta",
    },
    actions: {
      "apply-version": "Bu taslağı kontrol paneline uygula",
      resurface: "Duyuruyu kontrol panelinde tekrar göster",
      "mark-unread": "Duyuruyu okunmamış olarak işaretle",
      "resend-email": "Uygun alıcılara tekrar e-posta gönder",
    },
    languages: { en: "İngilizce", tr: "Türkçe" },
  },
};
const breakdownKeys = [
  "views",
  "reads",
  "dismissals",
  "emailSent",
  "emailFailed",
  "emailPending",
  "emailSkipped",
] as const;
const totals = ["targets", "dashboardDelivered", ...breakdownKeys] as const;
const actions = [
  "apply-version",
  "resurface",
  "mark-unread",
  "resend-email",
] as const;

export function AnnouncementReport({
  draft,
  language,
}: {
  draft: AnnouncementDraft;
  language: "en" | "tr";
}) {
  const text = copy[language];
  const [report, setReport] = useState<Report>();
  const [status, setStatus] = useState<"missing" | "failed" | number>();
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data, response } = await api.POST(
      "/api/v1/admin/announcements/report",
      { body: { id: draft.id } },
    );
    setReport(data);
    if (!data) setStatus(response.status === 404 ? "missing" : "failed");
  }

  async function run(action?: AnnouncementManagement["action"]) {
    setBusy(true);
    setStatus(undefined);
    try {
      if (action && report) {
        const { data } = await api.POST("/api/v1/admin/announcements/manage", {
          body: {
            id: draft.id,
            action,
            version:
              action === "apply-version"
                ? draft.version
                : report.dashboardVersion,
          },
        });
        if (!data) {
          setStatus("failed");
          return;
        }
        setStatus(data.affected);
      }
      await load();
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>{text.heading}</summary>
      <button type="button" disabled={busy} onClick={() => void run()}>
        {text.report}
      </button>
      {status !== undefined && (
        <p role="status">
          {typeof status === "number" ? text.changed(status) : text[status]}
        </p>
      )}
      {report && (
        <>
          <p>
            {text.version}: {report.dashboardVersion}
          </p>
          <dl>
            {totals.map((key) => (
              <div key={key}>
                <dt>{text.metrics[key]}</dt>
                <dd>{report[key]}</dd>
              </div>
            ))}
            <div>
              <dt>{text.readRate}</dt>
              <dd>
                {new Intl.NumberFormat(language, {
                  style: "percent",
                  maximumFractionDigits: 1,
                }).format(report.readRate)}
              </dd>
            </div>
          </dl>
          {report.breakdown.length > 0 && (
            <div
              role="region"
              aria-label={text.report}
              tabIndex={0}
              style={{ overflowX: "auto" }}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">{text.version}</th>
                    <th scope="col">{text.language}</th>
                    {breakdownKeys.map((key) => (
                      <th key={key} scope="col">
                        {text.metrics[key]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.breakdown.map((row) => (
                    <tr key={`${row.language}:${row.version}`}>
                      <td>{row.version}</td>
                      <td>{text.languages[row.language]}</td>
                      {breakdownKeys.map((key) => (
                        <td key={key}>{row[key]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p>
            <a
              href={`/api/v1/admin/announcements/report.csv?id=${encodeURIComponent(draft.id)}`}
            >
              {text.csv}
            </a>
          </p>
          {actions
            .filter(
              (action) => action !== "resend-email" || report.emailEnabled,
            )
            .map((action) => (
              <button
                type="button"
                key={action}
                disabled={busy || Date.parse(report.endsAt) <= Date.now()}
                onClick={() => void run(action)}
              >
                {text.actions[action]}
              </button>
            ))}
        </>
      )}
    </details>
  );
}
