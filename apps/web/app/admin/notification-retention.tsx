"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";
import { notificationRetentionSchema } from "@codomain/contracts/notifications";

const api = createPanelApi();
const endpoint = "/api/v1/admin/notification-retention";
const copy = {
  en: {
    title: "Notification retention",
    days: "Days to keep new notifications",
    description: "Existing notifications keep their original expiration dates.",
    save: "Save retention",
    saved: "Notification retention saved.",
    failed: "Notification retention could not be loaded or saved.",
  },
  tr: {
    title: "Bildirim saklama süresi",
    days: "Yeni bildirimlerin saklanacağı gün sayısı",
    description: "Mevcut bildirimlerin son kullanma tarihleri değişmez.",
    save: "Saklama süresini kaydet",
    saved: "Bildirim saklama süresi kaydedildi.",
    failed: "Bildirim saklama süresi yüklenemedi veya kaydedilemedi.",
  },
} as const;

export function NotificationRetention({
  language,
}: {
  language: keyof typeof copy;
}) {
  const text = copy[language];
  const [days, setDays] = useState<number>();
  const [status, setStatus] = useState<"failed" | "saved">();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    void api.GET(endpoint, { signal: request.signal }).then(
      ({ data }) => {
        if (request.signal.aborted) return;
        const parsed = notificationRetentionSchema.safeParse(data);
        if (parsed.success) setDays(parsed.data.days);
        else setStatus("failed");
      },
      () => {
        if (!request.signal.aborted) setStatus("failed");
      },
    );
    return () => request.abort();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("days");
    const input = notificationRetentionSchema.safeParse({
      days: Number(value),
    });
    if (!input.success) {
      setStatus("failed");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.POST(endpoint, { body: input.data });
      if (data) {
        setDays(data.days);
        setStatus("saved");
      } else setStatus("failed");
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="notification-retention">
      <h2 id="notification-retention">{text.title}</h2>
      <p>{text.description}</p>
      {days !== undefined && (
        <form key={days} onSubmit={(event) => void save(event)}>
          <label>
            {text.days}{" "}
            <input
              type="number"
              name="days"
              min={1}
              max={3650}
              required
              defaultValue={days}
            />
          </label>
          <button type="submit" disabled={busy}>
            {text.save}
          </button>
        </form>
      )}
      {status && <p role="status">{text[status]}</p>}
    </section>
  );
}
