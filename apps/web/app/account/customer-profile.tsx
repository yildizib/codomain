"use client";

import { useEffect, useState } from "react";
import { createPanelApi } from "../../src/api-client";
import {
  customerProfileRoute,
  rememberCustomerLanguage,
  type CustomerLanguage,
} from "../../src/customer-language";

const api = createPanelApi();
const copy = {
  en: {
    title: "Profile",
    language: "Profile language",
    loading: "Loading profile…",
    unavailable: "Your profile could not be loaded.",
    saveFailed: "Your language preference could not be saved.",
  },
  tr: {
    title: "Profil",
    language: "Profil dili",
    loading: "Profil yükleniyor…",
    unavailable: "Profilin yüklenemedi.",
    saveFailed: "Dil tercihin kaydedilemedi.",
  },
} as const;

export function CustomerProfile({
  language,
  csrfToken,
  onLanguage,
}: {
  language: CustomerLanguage;
  csrfToken: string;
  onLanguage: (language: CustomerLanguage) => void;
}) {
  const text = copy[language];
  const [email, setEmail] = useState<string | null>();
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    void api.GET(customerProfileRoute, { signal: request.signal }).then(
      ({ data }) => {
        if (request.signal.aborted) return;
        if (data?.language === "en" || data?.language === "tr") {
          onLanguage(data.language);
          setEmail(data.email);
        } else {
          setEmail(null);
        }
      },
      () => {
        if (!request.signal.aborted) setEmail(null);
      },
    );
    return () => request.abort();
  }, [onLanguage]);

  async function save(next: CustomerLanguage) {
    setSaving(true);
    setSaveFailed(false);
    try {
      const { data } = await api.POST(customerProfileRoute, {
        body: { language: next },
        headers: { "X-CSRF-Token": csrfToken },
      });
      if (data) {
        onLanguage(data.language);
        rememberCustomerLanguage(data.language);
      } else {
        setSaveFailed(true);
      }
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="customer-profile">
      <h2 id="customer-profile">{text.title}</h2>
      {email === undefined && <p role="status">{text.loading}</p>}
      {email === null && <p role="status">{text.unavailable}</p>}
      {email && (
        <>
          <p>{email}</p>
          <label>
            {text.language}{" "}
            <select
              aria-label={text.language}
              value={language}
              disabled={saving}
              onChange={(event) =>
                void save(event.currentTarget.value === "tr" ? "tr" : "en")
              }
            >
              <option value="en">English</option>
              <option value="tr">Türkçe</option>
            </select>
          </label>
        </>
      )}
      {saveFailed && <p role="alert">{text.saveFailed}</p>}
    </section>
  );
}
