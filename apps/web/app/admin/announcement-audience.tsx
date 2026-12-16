"use client";

import { useState, type FormEvent } from "react";
import {
  announcementAccountStatusSchema,
  announcementAudienceSchema,
  announcementScheduleSchema,
  type AnnouncementAudiencePreview,
  type AnnouncementDraft,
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
    schedule: "Schedule announcement",
    scheduled: "Announcement scheduled.",
    scheduleFailed:
      "The announcement could not be scheduled. Check the dates and reload the draft.",
    scheduleInvalid:
      "Enter an end time after the start time, and choose a delivery channel and placement.",
    scheduleSettings: "Delivery settings",
    start: "Start time (blank to send now)",
    end: "End time",
    targeting: "Targeting",
    dynamic: "Evaluate at send time",
    static: "Freeze matching accounts now",
    channels: { dashboard: "Dashboard", email: "Email" },
    placements: {
      notification: "Notification",
      banner: "Banner",
      modal: "Modal",
      toast: "Toast",
    },
    presentation: "Dashboard placements",
    dismissible: {
      banner: "Allow banner dismissal",
      modal: "Allow modal dismissal",
    },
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
    schedule: "Duyuruyu zamanla",
    scheduled: "Duyuru zamanlandı.",
    scheduleFailed:
      "Duyuru zamanlanamadı. Tarihleri kontrol edin ve taslağı yeniden yükleyin.",
    scheduleInvalid:
      "Başlangıçtan sonraki bir bitiş zamanı girin, teslimat kanalı ve gösterim yeri seçin.",
    scheduleSettings: "Teslimat ayarları",
    start: "Başlangıç (hemen göndermek için boş bırakın)",
    end: "Bitiş zamanı",
    targeting: "Hedefleme",
    dynamic: "Gönderim sırasında değerlendir",
    static: "Eşleşen hesapları şimdi sabitle",
    channels: { dashboard: "Kontrol paneli", email: "E-posta" },
    placements: {
      notification: "Bildirim",
      banner: "Bant",
      modal: "Pencere",
      toast: "Geçici bildirim",
    },
    presentation: "Kontrol panelinde gösterim yerleri",
    dismissible: {
      banner: "Bant kapatılabilsin",
      modal: "Pencere kapatılabilsin",
    },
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
const channels = ["dashboard", "email"] as const;
const placements = ["notification", "banner", "modal", "toast"] as const;

function localDateToIso(value: string) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : "";
}

export function AnnouncementAudience({
  language,
  draft,
}: {
  language: "en" | "tr";
  draft?: AnnouncementDraft | undefined;
}) {
  const text = copy[language];
  const [result, setResult] = useState<AnnouncementAudiencePreview>();
  const [status, setStatus] = useState<
    "invalid" | "failed" | "scheduled" | "scheduleFailed" | "scheduleInvalid"
  >();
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
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const scheduling = Boolean(
      draft && button?.getAttribute("value") === "schedule",
    );
    setBusy(true);
    try {
      if (scheduling && draft) {
        const parsed = announcementScheduleSchema.safeParse({
          id: draft.id,
          version: draft.version,
          audience: body,
          startsAt: field("startsAt")
            ? localDateToIso(field("startsAt"))
            : new Date().toISOString(),
          endsAt: localDateToIso(field("endsAt")),
          targeting: field("targeting"),
          channels: channels.filter((value) =>
            fields.getAll("channels").includes(value),
          ),
          placements: placements.filter((value) =>
            fields.getAll("placements").includes(value),
          ),
          dismissible: {
            banner: fields.has("dismissBanner"),
            modal: fields.has("dismissModal"),
          },
        });
        if (!parsed.success) {
          setStatus("scheduleInvalid");
          return;
        }
        const { data } = await api.POST(
          "/api/v1/admin/announcements/schedule",
          {
            body: { ...parsed.data, audience: body },
          },
        );
        setStatus(data ? "scheduled" : "scheduleFailed");
        return;
      }
      const { data } = await api.POST("/api/v1/admin/announcements/audience", {
        body,
      });
      if (data) setResult(data);
      else setStatus("failed");
    } catch {
      setStatus(scheduling ? "scheduleFailed" : "failed");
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
          <button type="submit" value="preview">
            {text.submit}
          </button>
          {draft && (
            <fieldset>
              <legend>
                {text.scheduleSettings}:{" "}
                {draft.content.translations[language]?.title ??
                  draft.content.translations.en.title}
              </legend>
              <label>
                {text.start}
                <input type="datetime-local" name="startsAt" />
              </label>
              <label>
                {text.end}
                <input type="datetime-local" name="endsAt" />
              </label>
              <label>
                {text.targeting}
                <select name="targeting">
                  <option value="dynamic">{text.dynamic}</option>
                  <option value="static">{text.static}</option>
                </select>
              </label>
              {channels.map((channel) => (
                <label key={channel}>
                  <input
                    type="checkbox"
                    name="channels"
                    value={channel}
                    defaultChecked={channel === "dashboard"}
                  />
                  {text.channels[channel]}
                </label>
              ))}
              <fieldset>
                <legend>{text.presentation}</legend>
                {placements.map((placement) => (
                  <label key={placement}>
                    <input
                      type="checkbox"
                      name="placements"
                      value={placement}
                      defaultChecked={placement === "notification"}
                    />
                    {text.placements[placement]}
                  </label>
                ))}
                <label>
                  <input type="checkbox" name="dismissBanner" defaultChecked />
                  {text.dismissible.banner}
                </label>
                <label>
                  <input type="checkbox" name="dismissModal" defaultChecked />
                  {text.dismissible.modal}
                </label>
              </fieldset>
              <button type="submit" value="schedule">
                {text.schedule}
              </button>
            </fieldset>
          )}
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
