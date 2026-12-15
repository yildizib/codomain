"use client";

import { useEffect, useState } from "react";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const loadActivity = (signal: AbortSignal) =>
  api.GET("/api/v1/account/activity", { signal });
type Activity = NonNullable<Awaited<ReturnType<typeof loadActivity>>["data"]>;

const copy = {
  en: {
    title: "Recent site activity",
    failed: "Could not load site activity.",
    empty: "No site activity yet.",
    loading: "Loading site activity…",
    panel: "Dashboard",
    mcp: "Assistant",
    site: "Site",
    actions: new Map([
      ["site.created", "Site created"],
      ["site.trashed", "Site moved to trash"],
      ["site.restored", "Site restored"],
      ["site.published", "Site published"],
      ["site.unpublished", "Site taken offline"],
      ["upload.committed", "Draft updated"],
      ["site.indexing-enabled", "Indexing enabled"],
      ["site.indexing-disabled", "Indexing disabled"],
      ["draft.lease-force-released", "Draft lease released"],
      ["upload.infected", "Unsafe upload blocked"],
    ]),
  },
  tr: {
    title: "Son site etkinlikleri",
    failed: "Site etkinlikleri yüklenemedi.",
    empty: "Henüz site etkinliği yok.",
    loading: "Site etkinlikleri yükleniyor…",
    panel: "Kontrol paneli",
    mcp: "Asistan",
    site: "Site",
    actions: new Map([
      ["site.created", "Site oluşturuldu"],
      ["site.trashed", "Site çöpe taşındı"],
      ["site.restored", "Site geri yüklendi"],
      ["site.published", "Site yayınlandı"],
      ["site.unpublished", "Site yayından kaldırıldı"],
      ["upload.committed", "Taslak güncellendi"],
      ["site.indexing-enabled", "Dizinleme açıldı"],
      ["site.indexing-disabled", "Dizinleme kapatıldı"],
      ["draft.lease-force-released", "Taslak düzenleme kilidi kaldırıldı"],
      ["upload.infected", "Güvensiz yükleme engellendi"],
    ]),
  },
} as const;

export function CustomerActivity({
  language,
  refresh,
}: {
  language: keyof typeof copy;
  refresh: number;
}) {
  const text = copy[language];
  const [activity, setActivity] = useState<Activity | null>();
  useEffect(() => {
    const request = new AbortController();
    const receive = (value: Activity | null) => {
      if (!request.signal.aborted) setActivity(value);
    };
    void loadActivity(request.signal).then(
      ({ data }) => receive(data ?? null),
      () => receive(null),
    );
    return () => request.abort();
  }, [refresh]);
  return (
    <section aria-labelledby="customer-activity">
      <h2 id="customer-activity">{text.title}</h2>
      {activity === undefined && <p role="status">{text.loading}</p>}
      {activity === null && <p role="status">{text.failed}</p>}
      {activity?.length === 0 && <p>{text.empty}</p>}
      {activity && (
        <ul>
          {activity.map(({ id, action, channel, occurredAt, siteId }) => (
            <li key={id}>
              {text.actions.get(action) ?? action} — {text[channel]} —{" "}
              <time dateTime={occurredAt}>
                {new Date(occurredAt).toLocaleString(language)}
              </time>
              {" — "}
              {text.site}: {siteId}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
