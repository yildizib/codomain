"use client";

import { useState } from "react";
import type {
  AnnouncementDraft,
  AnnouncementManagement,
  AnnouncementReport as Report,
} from "@codomain/contracts/announcements";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { fill, useAdminText } from "./use-admin-text";

const api = createPanelApi();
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

export function AnnouncementReport({ draft }: { draft: AnnouncementDraft }) {
  const language = useLanguageValue();
  const text = useAdminText("announcementReport");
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
    <details className="rounded-card border border-line bg-surface p-[18px] desk:p-6">
      <summary className="min-h-11 cursor-pointer font-semibold">
        {text.heading}
      </summary>
      <div className="mt-3 flex flex-wrap gap-3">
        <Button disabled={busy} onClick={() => void run()}>
          {text.report}
        </Button>
      </div>
      {status !== undefined && (
        <Notice>
          {typeof status === "number"
            ? fill(text.changed, { affected: status })
            : text[status]}
        </Notice>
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
          <div className="flex flex-wrap gap-3">
            {actions
              .filter(
                (action) => action !== "resend-email" || report.emailEnabled,
              )
              .map((action) => (
                <Button
                  type="button"
                  key={action}
                  disabled={busy || Date.parse(report.endsAt) <= Date.now()}
                  onClick={() => void run(action)}
                >
                  {text.actions[action]}
                </Button>
              ))}
          </div>
        </>
      )}
    </details>
  );
}
