"use client";

import { useEffect, useState } from "react";
import type { NotificationPreferenceChange } from "@codomain/contracts/notifications";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const endpoint = "/api/v1/account/notification-preferences";
const loadPreferences = (signal: AbortSignal) => api.GET(endpoint, { signal });
type Preferences = NonNullable<
  Awaited<ReturnType<typeof loadPreferences>>["data"]
>;
const copy = {
  en: {
    title: "Notification preferences",
    dashboard: "Dashboard",
    email: "Email",
    required: "Required",
    loading: "Loading notification preferences…",
    failed: "Notification preferences are temporarily unavailable.",
    saveFailed: "The preference could not be saved.",
    security: "Account security",
    "account-deletion": "Account deletion",
    "quota-warning": "Approaching quota",
    "quota-exhausted": "Quota exhausted",
    "archive-ready": "Archive ready",
    maintenance: "Maintenance",
    publication: "Publication",
    announcement: "Announcements",
    "usage-summary": "Usage summaries",
  },
  tr: {
    title: "Bildirim tercihleri",
    dashboard: "Kontrol paneli",
    email: "E-posta",
    required: "Zorunlu",
    loading: "Bildirim tercihleri yükleniyor…",
    failed: "Bildirim tercihlerine şu anda ulaşılamıyor.",
    saveFailed: "Tercih kaydedilemedi.",
    security: "Hesap güvenliği",
    "account-deletion": "Hesap silme",
    "quota-warning": "Kotaya yaklaşılıyor",
    "quota-exhausted": "Kota doldu",
    "archive-ready": "Arşiv hazır",
    maintenance: "Bakım",
    publication: "Yayınlama",
    announcement: "Duyurular",
    "usage-summary": "Kullanım özetleri",
  },
} as const;

export function NotificationPreferences({
  language,
  csrfToken,
}: {
  language: keyof typeof copy;
  csrfToken: string;
}) {
  const text = copy[language];
  const [preferences, setPreferences] = useState<Preferences | null>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    const receive = (value: Preferences | null) => {
      if (!request.signal.aborted) setPreferences(value);
    };
    void loadPreferences(request.signal).then(
      ({ data }) => receive(data ?? null),
      () => receive(null),
    );
    return () => request.abort();
  }, []);

  async function save(change: NotificationPreferenceChange) {
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await api.POST(endpoint, {
        body: change,
        headers: { "X-CSRF-Token": csrfToken },
      });
      if (data) setPreferences(data);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="notification-preferences">
      <h2 id="notification-preferences">{text.title}</h2>
      {preferences === undefined && <p role="status">{text.loading}</p>}
      {preferences === null && <p role="status">{text.failed}</p>}
      {failed && <p role="alert">{text.saveFailed}</p>}
      {preferences && (
        <ul>
          {preferences.map(({ type, channel, enabled, required }) => (
            <li key={`${type}:${channel}`}>
              <label>
                <input
                  type="checkbox"
                  checked={enabled}
                  disabled={busy || required}
                  onChange={(event) =>
                    void save({
                      type,
                      channel,
                      enabled: event.currentTarget.checked,
                    })
                  }
                />{" "}
                {text[type]} — {text[channel]}
                {required && ` (${text.required})`}
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
