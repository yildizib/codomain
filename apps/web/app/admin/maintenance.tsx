"use client";

import { useState, type FormEvent } from "react";
import {
  maintenanceCommandSchema,
  maintenanceSurfaceSchema,
} from "@codomain/contracts/maintenance";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Maintenance",
    surface: "Affected service",
    clear: "Clear the selected maintenance window",
    start: "Starts at (local time; leave blank to start now)",
    end: "Expected end (local time)",
    english: "English description",
    turkish: "Turkish description",
    save: "Save maintenance",
    saved: "Maintenance settings saved.",
    failed: "Maintenance could not be saved. Check the dates and descriptions.",
    surfaces: {
      landing: "Landing page",
      registration: "Registration",
      dashboard: "Dashboard",
      mcp: "MCP",
      uploads: "Uploads",
      publishing: "Publishing",
      "draft-preview": "Draft and preview links",
      live: "Live sites",
    },
  },
  tr: {
    title: "Bakım",
    surface: "Etkilenen hizmet",
    clear: "Seçili bakım zamanlamasını kaldır",
    start: "Başlangıç (yerel saat; hemen başlatmak için boş bırakın)",
    end: "Beklenen bitiş (yerel saat)",
    english: "İngilizce açıklama",
    turkish: "Türkçe açıklama",
    save: "Bakımı kaydet",
    saved: "Bakım ayarları kaydedildi.",
    failed: "Bakım kaydedilemedi. Tarihleri ve açıklamaları kontrol edin.",
    surfaces: {
      landing: "Ana sayfa",
      registration: "Kayıt",
      dashboard: "Kontrol paneli",
      mcp: "MCP",
      uploads: "Yüklemeler",
      publishing: "Yayımlama",
      "draft-preview": "Taslak ve önizleme bağlantıları",
      live: "Yayındaki siteler",
    },
  },
};

export function Maintenance({ language }: { language: keyof typeof copy }) {
  const text = copy[language];
  const [clear, setClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"saved" | "failed">();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(undefined);
    try {
      const start = fields.get("start");
      const input = maintenanceCommandSchema.safeParse({
        surface: fields.get("surface"),
        window: clear
          ? null
          : {
              startsAt: (start
                ? new Date(String(start))
                : new Date()
              ).toISOString(),
              endsAt: new Date(String(fields.get("end") ?? "")).toISOString(),
              description: { en: fields.get("en"), tr: fields.get("tr") },
            },
      });
      if (!input.success) {
        setMessage("failed");
        return;
      }
      const { data } = await api.POST("/api/v1/admin/maintenance", {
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
    <section aria-labelledby="admin-maintenance">
      <h2 id="admin-maintenance">{text.title}</h2>
      <form onSubmit={(event) => void save(event)}>
        <label>
          {text.surface}
          <select name="surface">
            {maintenanceSurfaceSchema.options.map((surface) => (
              <option key={surface} value={surface}>
                {text.surfaces[surface]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={clear}
            onChange={(event) => setClear(event.target.checked)}
          />
          {text.clear}
        </label>
        {!clear && (
          <>
            <label>
              {text.start}
              <input type="datetime-local" name="start" />
            </label>
            <label>
              {text.end}
              <input type="datetime-local" name="end" required />
            </label>
            <label>
              {text.english}
              <textarea name="en" maxLength={500} required />
            </label>
            <label>
              {text.turkish}
              <textarea name="tr" maxLength={500} required />
            </label>
          </>
        )}
        <button type="submit" disabled={busy}>
          {text.save}
        </button>
      </form>
      {message && <p role="status">{text[message]}</p>}
    </section>
  );
}
