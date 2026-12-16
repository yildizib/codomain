"use client";

import { useState } from "react";
import {
  operatorHealthSchema,
  type OperatorHealthSnapshot,
} from "@codomain/contracts/operator-health";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const translations = {
  en: {
    title: "Operator health",
    refresh: "Refresh health",
    failed: "Health information could not be loaded.",
    database: "PostgreSQL",
    redis: "Redis",
    smtpConfiguration: "SMTP connection",
    api: "API",
    mcp: "MCP",
    web: "Web",
    gateway: "Caddy gateway",
    worker: "Worker",
    scanner: "ClamAV scanner",
    certificate: "TLS certificate expiry",
    backup: "Last successful backup",
    cpu: "CPU load averages",
    memory: "Free / total memory",
    disk: "Free / total storage",
    pending: "Pending dispatches",
    processing: "Running jobs",
    uncertain: "Jobs requiring reconciliation",
    available: "Available",
    unavailable: "Unavailable",
    unconfigured: "Unconfigured",
  },
  tr: {
    title: "Sistem sağlığı",
    refresh: "Sağlık bilgilerini yenile",
    failed: "Sağlık bilgileri yüklenemedi.",
    database: "PostgreSQL",
    redis: "Redis",
    smtpConfiguration: "SMTP bağlantısı",
    api: "API",
    mcp: "MCP",
    web: "Web",
    gateway: "Caddy ağ geçidi",
    worker: "Arka plan işleyicisi",
    scanner: "ClamAV tarayıcısı",
    certificate: "TLS sertifikası son kullanma tarihi",
    backup: "Son başarılı yedekleme",
    cpu: "Ortalama CPU yükü",
    memory: "Boş / toplam bellek",
    disk: "Boş / toplam depolama",
    pending: "Gönderilmeyi bekleyen işler",
    processing: "Çalışan işler",
    uncertain: "Kontrol gerektiren işler",
    available: "Kullanılabilir",
    unavailable: "Kullanılamıyor",
    unconfigured: "Yapılandırılmamış",
  },
};

export function OperatorHealth({
  language,
}: {
  language: keyof typeof translations;
}) {
  const text = translations[language];
  const [snapshot, setSnapshot] = useState<OperatorHealthSnapshot>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  const gib = (bytes: number) =>
    `${number.format(bytes / (1024 * 1024 * 1024))} GiB`;

  async function refresh() {
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await api.GET("/api/v1/admin/health");
      const parsed = operatorHealthSchema.safeParse(data);
      if (!parsed.success) {
        setFailed(true);
        return;
      }
      setSnapshot(parsed.data);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="operator-health">
      <h2 id="operator-health">{text.title}</h2>
      <button type="button" disabled={busy} onClick={() => void refresh()}>
        {text.refresh}
      </button>
      {failed && <p role="status">{text.failed}</p>}
      {snapshot && (
        <>
          <p>
            <time dateTime={snapshot.observedAt}>
              {new Date(snapshot.observedAt).toLocaleString(language)}
            </time>
          </p>
          <dl>
            {(
              [
                "api",
                "mcp",
                "web",
                "gateway",
                "worker",
                "scanner",
                "database",
                "redis",
                "smtpConfiguration",
              ] as const
            ).map((probe) => {
              const result = snapshot[probe];
              return (
                result && (
                  <div key={probe}>
                    <dt>{text[probe]}</dt>
                    <dd>
                      {text[result.status]}
                      {result.durationMs !== null &&
                        ` (${number.format(result.durationMs)} ms)`}
                    </dd>
                  </div>
                )
              );
            })}
            <dt>{text.cpu}</dt>
            <dd>
              {snapshot.cpuLoad
                .map((value) => number.format(value))
                .join(" / ")}
            </dd>
            <dt>{text.memory}</dt>
            <dd>
              {gib(snapshot.memory.freeBytes)} /{" "}
              {gib(snapshot.memory.totalBytes)}
            </dd>
            <dt>{text.disk}</dt>
            <dd>
              {snapshot.disk
                ? `${gib(snapshot.disk.freeBytes)} / ${gib(snapshot.disk.totalBytes)}`
                : text.unavailable}
            </dd>
            <dt>{text.certificate}</dt>
            <dd>
              {snapshot.certificateExpiresAt
                ? new Date(snapshot.certificateExpiresAt).toLocaleString(
                    language,
                  )
                : text.unavailable}
            </dd>
            <dt>{text.backup}</dt>
            <dd>
              {snapshot.lastSuccessfulBackupAt
                ? new Date(snapshot.lastSuccessfulBackupAt).toLocaleString(
                    language,
                  )
                : text.unavailable}
            </dd>
            {snapshot.jobs && (
              <>
                <dt>{text.pending}</dt>
                <dd>{number.format(snapshot.jobs.pendingDispatches)}</dd>
                <dt>{text.processing}</dt>
                <dd>{number.format(snapshot.jobs.processing)}</dd>
                <dt>{text.uncertain}</dt>
                <dd>{number.format(snapshot.jobs.uncertain)}</dd>
              </>
            )}
          </dl>
        </>
      )}
    </section>
  );
}
