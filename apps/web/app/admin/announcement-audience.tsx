"use client";

import { useState, type FormEvent } from "react";
import {
  announcementAccountStatusSchema,
  announcementAudienceSchema,
  type AnnouncementAudiencePreview,
} from "@codomain/contracts/announcements";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Announcement audience",
    help: "Leave filters blank to match all verified accounts. Traffic uses the current pool or site quotas. MCP activity and sign-ins use retained records.",
    accounts: "Account IDs (comma separated)",
    emails: "Email addresses (comma separated)",
    status: "Account status",
    language: "Profile language",
    registered: "Registration date range",
    lastSignIn: "Last successful sign-in range",
    sites: "Site count",
    activeSites: "Online, unrestricted site count",
    from: "From",
    through: "Through",
    min: "Minimum",
    max: "Maximum",
    minimumStoragePercent: "Minimum storage utilization (%)",
    minimumTrafficPercent: "Minimum traffic utilization (%)",
    usedMcpSince: "Recorded MCP site activity since",
    submit: "Preview audience",
    invalid: "Check the IDs, email addresses, and filter ranges.",
    failed: "The audience preview could not be loaded.",
    matched: "Matched",
    dashboard: "Dashboard enabled",
    email: "Email enabled",
    sample: "Sample of matching accounts (up to 50)",
    states: {
      active: "Active",
      suspended: "Suspended",
      "pending-deletion": "Pending deletion",
    },
    languages: { en: "English", tr: "Turkish" },
  },
  tr: {
    title: "Duyuru hedef kitlesi",
    help: "Tüm doğrulanmış hesapları eşleştirmek için filtreleri boş bırakın. Trafik için güncel havuz veya site kotası kullanılır. MCP etkinliği ve girişler saklanan kayıtlardan alınır.",
    accounts: "Hesap kimlikleri (virgülle ayırın)",
    emails: "E-posta adresleri (virgülle ayırın)",
    status: "Hesap durumu",
    language: "Profil dili",
    registered: "Kayıt tarihi aralığı",
    lastSignIn: "Son başarılı giriş tarihi aralığı",
    sites: "Site sayısı",
    activeSites: "Çevrimiçi ve kısıtlanmamış site sayısı",
    from: "Başlangıç",
    through: "Bitiş",
    min: "En az",
    max: "En çok",
    minimumStoragePercent: "En az depolama kullanımı (%)",
    minimumTrafficPercent: "En az trafik kullanımı (%)",
    usedMcpSince: "Bu tarihten sonra kayıtlı MCP site etkinliği",
    submit: "Hedef kitleyi önizle",
    invalid:
      "Kimlikleri, e-posta adreslerini ve filtre aralıklarını kontrol edin.",
    failed: "Hedef kitle önizlemesi yüklenemedi.",
    matched: "Eşleşen",
    dashboard: "Kontrol paneli açık",
    email: "E-posta açık",
    sample: "Eşleşen hesaplardan örnekler (en fazla 50)",
    states: {
      active: "Etkin",
      suspended: "Askıya alınmış",
      "pending-deletion": "Silinmeyi bekliyor",
    },
    languages: { en: "İngilizce", tr: "Türkçe" },
  },
};
const statuses = announcementAccountStatusSchema.options;
const languages = ["en", "tr"] as const;
const dateRanges = ["registered", "lastSignIn"] as const;
const counts = ["sites", "activeSites"] as const;
const percents = ["minimumStoragePercent", "minimumTrafficPercent"] as const;

function localDateToIso(value: string) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : "";
}

export function AnnouncementAudience({ language }: { language: "en" | "tr" }) {
  const text = copy[language];
  const [result, setResult] = useState<AnnouncementAudiencePreview>();
  const [status, setStatus] = useState<"invalid" | "failed">();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const field = (name: string) => String(fields.get(name) ?? "").trim();
    const values = (name: string) =>
      field(name)
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
    const accounts = values("accounts");
    const emails = values("emails");
    const selectedStatuses = statuses.filter((value) =>
      fields.getAll("statuses").includes(value),
    );
    const selectedLanguages = languages.filter((value) =>
      fields.getAll("languages").includes(value),
    );
    const body = {
      ...(accounts.length && { accounts }),
      ...(emails.length && { emails }),
      ...(selectedStatuses.length && { statuses: selectedStatuses }),
      ...(selectedLanguages.length && { languages: selectedLanguages }),
      ...Object.fromEntries(
        dateRanges.flatMap((key) => {
          const from = field(`${key}-from`);
          const through = field(`${key}-through`);
          return from || through
            ? [
                [
                  key,
                  {
                    from: localDateToIso(from),
                    through: localDateToIso(through),
                  },
                ],
              ]
            : [];
        }),
      ),
      ...Object.fromEntries(
        counts.flatMap((key) => {
          const min = field(`${key}-min`);
          const max = field(`${key}-max`);
          return min || max
            ? [
                [
                  key,
                  {
                    min: min ? Number(min) : 0,
                    max: max ? Number(max) : Number.MAX_SAFE_INTEGER,
                  },
                ],
              ]
            : [];
        }),
      ),
      ...Object.fromEntries(
        percents.flatMap((key) =>
          field(key) ? [[key, Number(field(key))]] : [],
        ),
      ),
      ...(field("usedMcpSince") && {
        usedMcpSince: localDateToIso(field("usedMcpSince")),
      }),
    };
    setResult(undefined);
    setStatus(undefined);
    if (!announcementAudienceSchema.safeParse(body).success) {
      setStatus("invalid");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.POST("/api/v1/admin/announcements/audience", {
        body,
      });
      if (data) setResult(data);
      else setStatus("failed");
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details>
      <summary>{text.title}</summary>
      <p>{text.help}</p>
      <form
        onSubmit={submit}
        onChange={() => {
          setResult(undefined);
          setStatus(undefined);
        }}
      >
        <fieldset disabled={busy}>
          <legend>{text.title}</legend>
          <label>
            {text.accounts}
            <input name="accounts" />
          </label>
          <label>
            {text.emails}
            <input name="emails" />
          </label>
          <fieldset>
            <legend>{text.status}</legend>
            {statuses.map((value) => (
              <label key={value}>
                <input type="checkbox" name="statuses" value={value} />
                {text.states[value]}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>{text.language}</legend>
            {languages.map((value) => (
              <label key={value}>
                <input type="checkbox" name="languages" value={value} />
                {text.languages[value]}
              </label>
            ))}
          </fieldset>
          {dateRanges.map((key) => (
            <fieldset key={key}>
              <legend>{text[key]}</legend>
              <label>
                {text.from}
                <input type="datetime-local" name={`${key}-from`} />
              </label>
              <label>
                {text.through}
                <input type="datetime-local" name={`${key}-through`} />
              </label>
            </fieldset>
          ))}
          {counts.map((key) => (
            <fieldset key={key}>
              <legend>{text[key]}</legend>
              <label>
                {text.min}
                <input type="number" min={0} name={`${key}-min`} />
              </label>
              <label>
                {text.max}
                <input type="number" min={0} name={`${key}-max`} />
              </label>
            </fieldset>
          ))}
          {percents.map((key) => (
            <label key={key}>
              {text[key]}
              <input type="number" min={1} max={100} name={key} />
            </label>
          ))}
          <label>
            {text.usedMcpSince}
            <input type="datetime-local" name="usedMcpSince" />
          </label>
          <button type="submit">{text.submit}</button>
        </fieldset>
      </form>
      {status && <p role="status">{text[status]}</p>}
      {result && (
        <>
          <p role="status">
            {text.matched}: {result.matched} · {text.dashboard}:{" "}
            {result.dashboard} · {text.email}: {result.email}
          </p>
          {result.sample.length > 0 && (
            <>
              <h3>{text.sample}</h3>
              <ul>
                {result.sample.map((recipient) => (
                  <li key={recipient.accountId}>
                    {recipient.email} · {text.languages[recipient.language]} ·{" "}
                    {text.states[recipient.status]}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </details>
  );
}
