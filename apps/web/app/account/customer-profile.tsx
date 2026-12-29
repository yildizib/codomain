"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { createPanelApi } from "../../src/api-client";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Notice } from "../../src/components/ui/notice";
import { Select } from "../../src/components/ui/select";
import {
  customerProfileRoute,
  rememberCustomerLanguage,
  useLanguageValue,
  type CustomerLanguage,
} from "../../src/customer-language";

const api = createPanelApi();

/** `language` and `onLanguage` are kept only so the old account page compiles. */
export function CustomerProfile({
  csrfToken,
  onLanguage,
}: {
  language?: CustomerLanguage;
  csrfToken: string;
  onLanguage?: (language: CustomerLanguage) => void;
}) {
  const t = useTranslations("settings.profile");
  const language = useLanguageValue();
  const [email, setEmail] = useState<string | null>();
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    void api.GET(customerProfileRoute, { signal: request.signal }).then(
      ({ data }) => {
        if (request.signal.aborted) return;
        if (data?.language === "en" || data?.language === "tr") {
          onLanguage?.(data.language);
          rememberCustomerLanguage(data.language);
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
        onLanguage?.(data.language);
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
    <div className="flex flex-col gap-4">
      {email === undefined && <p role="status">{t("loading")}</p>}
      {email === null && <Notice tone="danger">{t("unavailable")}</Notice>}
      {email && (
        <>
          <Field label={t("email")}>
            <Input value={email} readOnly />
          </Field>
          <Field label={t("language")}>
            <Select
              aria-label={t("languageLabel")}
              value={language}
              disabled={saving}
              onChange={(event) =>
                void save(event.currentTarget.value === "tr" ? "tr" : "en")
              }
            >
              <option value="en">English</option>
              <option value="tr">Türkçe</option>
            </Select>
          </Field>
        </>
      )}
      {saveFailed && <Notice tone="danger">{t("saveFailed")}</Notice>}
    </div>
  );
}
