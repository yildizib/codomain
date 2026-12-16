"use client";

import { useState, type FormEvent } from "react";
import { adminLimitSchema } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Platform defaults and account limits",
    resource: "Resource",
    account: "Account ID (blank for platform default)",
    value: "Limit (blank to reset)",
    reason: "Reason",
    button: "Save limit",
    saved: "Limit saved.",
    failed: "The limit could not be saved. Check the account and value.",
    resources: {
      "panel-sessions": "Dashboard sessions",
      "mcp-tokens": "Active MCP tokens",
      "site-slots": "Sites",
      "subdomain-changes": "Subdomain changes",
      "account-storage-bytes": "Account storage (bytes)",
      "export-cooldown-hours": "Time between exports (hours)",
      "upload-file-bytes": "Upload file size (bytes)",
      "upload-batch-bytes": "Upload batch size (bytes)",
      "upload-files-per-batch": "Files per upload batch",
      "upload-processing-seconds": "Upload processing timeout (seconds)",
      "draft-lease-seconds": "Draft lease inactivity timeout (seconds)",
      "versions-per-site": "Retained versions per site",
      "redirects-per-site": "Redirects per site",
      "monthly-site-traffic-bytes": "Site traffic from next UTC month (bytes)",
      "mcp-account-requests": "MCP requests per account per minute",
      "mcp-token-requests": "MCP requests per token per minute",
      "mcp-site-creations": "MCP site creations per hour",
      "mcp-active-operations": "Concurrent MCP operations",
    },
  },
  tr: {
    title: "Platform varsayılanları ve hesap sınırları",
    resource: "Kaynak",
    account: "Hesap kimliği (platform varsayılanı için boş bırakın)",
    value: "Sınır (sıfırlamak için boş bırakın)",
    reason: "Neden",
    button: "Sınırı kaydet",
    saved: "Sınır kaydedildi.",
    failed: "Sınır kaydedilemedi. Hesabı ve değeri kontrol edin.",
    resources: {
      "panel-sessions": "Kontrol paneli oturumları",
      "mcp-tokens": "Etkin MCP anahtarları",
      "site-slots": "Siteler",
      "subdomain-changes": "Alt alan adı değişiklikleri",
      "account-storage-bytes": "Hesap depolaması (bayt)",
      "export-cooldown-hours": "Dışa aktarmalar arasındaki süre (saat)",
      "upload-file-bytes": "Yükleme dosya boyutu (bayt)",
      "upload-batch-bytes": "Yükleme grubu boyutu (bayt)",
      "upload-files-per-batch": "Yükleme grubu başına dosya",
      "upload-processing-seconds": "Yükleme işleme süresi (saniye)",
      "draft-lease-seconds":
        "Taslak düzenleme kilidi boşta kalma süresi (saniye)",
      "versions-per-site": "Site başına saklanan sürümler",
      "redirects-per-site": "Site başına yönlendirme sayısı",
      "monthly-site-traffic-bytes":
        "Sonraki UTC ayından itibaren site trafiği (bayt)",
      "mcp-account-requests": "Hesap başına dakikalık MCP isteği",
      "mcp-token-requests": "Anahtar başına dakikalık MCP isteği",
      "mcp-site-creations": "Saatlik MCP site oluşturma sayısı",
      "mcp-active-operations": "Eşzamanlı MCP işlemleri",
    },
  },
};

export function Limits({ language }: { language: keyof typeof copy }) {
  const text = copy[language];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"saved" | "failed">();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = fields.get("value");
    const input = adminLimitSchema.safeParse({
      resource: fields.get("resource"),
      accountId: String(fields.get("accountId") ?? "").trim() || null,
      value: value ? Number(value) : null,
      reason: fields.get("reason"),
    });
    if (!input.success) {
      setMessage("failed");
      return;
    }
    setBusy(true);
    setMessage(undefined);
    try {
      const { data } = await api.POST("/api/v1/admin/limits", {
        body: input.data,
      });
      setMessage(data?.accepted ? "saved" : "failed");
    } catch {
      setMessage("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="admin-limits">
      <h2 id="admin-limits">{text.title}</h2>
      <form onSubmit={(event) => void save(event)}>
        <label>
          {text.resource}
          <select name="resource">
            {Object.entries(text.resources).map(([resource, label]) => (
              <option key={resource} value={resource}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text.account}
          <input name="accountId" autoComplete="off" />
        </label>
        <label>
          {text.value}
          <input name="value" type="number" min={0} step={1} />
        </label>
        <label>
          {text.reason}
          <textarea name="reason" maxLength={500} required />
        </label>
        <button type="submit" disabled={busy}>
          {text.button}
        </button>
      </form>
      {message && <p role="status">{text[message]}</p>}
    </section>
  );
}
