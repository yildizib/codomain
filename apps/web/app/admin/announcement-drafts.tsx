"use client";

import { useState, type FormEvent } from "react";
import {
  announcementContentSchema,
  type AnnouncementDraft,
  type AnnouncementDraftCommand,
} from "@codomain/contracts/announcements";
import { createPanelApi } from "../../src/api-client";
import { AnnouncementAudience } from "./announcement-audience";
import { AnnouncementReport } from "./announcement-report";

const api = createPanelApi();
const route = "/api/v1/admin/announcements";
const versionsRoute = "/api/v1/admin/announcements/versions";
const severities = announcementContentSchema.shape.severity.options;
const copy = {
  en: {
    heading: "Announcement drafts",
    refresh: "Load recent drafts",
    drafts: "Recent drafts",
    create: "Create a new draft",
    severity: "Severity",
    english: "English (required)",
    turkish: "Turkish (optional)",
    title: "Title",
    body: "Body",
    preview: "Preview draft",
    save: "Save announcement draft",
    history: "Previous versions",
    older: "Load older versions",
    rollback: "Restore as a new version",
    saved: "Announcement draft saved.",
    invalid:
      "Enter an English title and body. If you add Turkish, enter both fields.",
    failed: "The announcement request could not be completed.",
    stale: "This draft changed. Reload the latest version before saving.",
    version: "Version",
    levels: {
      informational: "Informational",
      maintenance: "Maintenance",
      warning: "Warning",
      critical: "Critical",
    },
  },
  tr: {
    heading: "Duyuru taslakları",
    refresh: "Son taslakları yükle",
    drafts: "Son taslaklar",
    create: "Yeni taslak oluştur",
    severity: "Önem düzeyi",
    english: "İngilizce (zorunlu)",
    turkish: "Türkçe (isteğe bağlı)",
    title: "Başlık",
    body: "İçerik",
    preview: "Taslağı önizle",
    save: "Duyuru taslağını kaydet",
    history: "Önceki sürümler",
    older: "Daha eski sürümleri yükle",
    rollback: "Yeni sürüm olarak geri yükle",
    saved: "Duyuru taslağı kaydedildi.",
    invalid:
      "İngilizce başlık ve içerik girin. Türkçe ekleyecekseniz iki alanı da doldurun.",
    failed: "Duyuru işlemi tamamlanamadı.",
    stale: "Taslak değişti. Kaydetmeden önce son sürümü yeniden yükleyin.",
    version: "Sürüm",
    levels: {
      informational: "Bilgilendirme",
      maintenance: "Bakım",
      warning: "Uyarı",
      critical: "Kritik",
    },
  },
};

export function AnnouncementDrafts({ language }: { language: "en" | "tr" }) {
  const text = copy[language];
  const [drafts, setDrafts] = useState<AnnouncementDraft[]>([]);
  const [current, setCurrent] = useState<AnnouncementDraft>();
  const [versions, setVersions] = useState<AnnouncementDraft[]>([]);
  const [moreVersions, setMoreVersions] = useState(false);
  const [preview, setPreview] = useState<{ title: string; body: string }>();
  const [status, setStatus] = useState<
    "saved" | "invalid" | "failed" | "stale"
  >();
  const [busy, setBusy] = useState(false);
  const [formKey, resetForm] = useState(0);

  async function load() {
    setBusy(true);
    setStatus(undefined);
    try {
      const { data } = await api.GET(route);
      if (!data) {
        setStatus("failed");
        return;
      }
      setDrafts(data);
      if (current) openDraft(data.find(({ id }) => id === current.id));
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  function openDraft(draft?: AnnouncementDraft) {
    setCurrent(draft);
    setVersions([]);
    setMoreVersions(false);
    setPreview(undefined);
    resetForm((key) => key + 1);
  }

  async function loadVersions(before?: number) {
    if (!current) return;
    setBusy(true);
    setStatus(undefined);
    try {
      const { data } = await api.POST(versionsRoute, {
        body:
          before === undefined
            ? { id: current.id }
            : { id: current.id, before },
      });
      if (!data) {
        setStatus("failed");
        return;
      }
      setVersions((shown) =>
        before === undefined ? data : [...shown, ...data],
      );
      setMoreVersions(data.length === 50);
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  async function save(command: AnnouncementDraftCommand) {
    setBusy(true);
    setStatus(undefined);
    try {
      const { data, response } = await api.POST(route, { body: command });
      if (!data) {
        setStatus(response.status === 409 ? "stale" : "failed");
        return;
      }
      setDrafts((shown) => [data, ...shown.filter(({ id }) => id !== data.id)]);
      openDraft(data);
      setStatus("saved");
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const translation = (locale: "en" | "tr") => ({
      title: String(fields.get(`${locale}-title`) ?? "").trim(),
      body: String(fields.get(`${locale}-body`) ?? "").trim(),
    });
    const tr = translation("tr");
    const content = announcementContentSchema.safeParse({
      severity: fields.get("severity"),
      translations: {
        en: translation("en"),
        tr: tr.title || tr.body ? tr : null,
      },
    });
    if (!content.success) {
      setPreview(undefined);
      setStatus("invalid");
      return;
    }
    const button = (event.nativeEvent as SubmitEvent).submitter;
    if (button?.getAttribute("value") === "preview") {
      setStatus(undefined);
      setPreview(
        content.data.translations[language] ?? content.data.translations.en,
      );
      return;
    }
    void save(
      current
        ? {
            action: "edit",
            id: current.id,
            expectedVersion: current.version,
            content: content.data,
          }
        : { action: "create", content: content.data },
    );
  }

  return (
    <section aria-labelledby="announcement-drafts-heading">
      <h2 id="announcement-drafts-heading">{text.heading}</h2>
      <button type="button" disabled={busy} onClick={() => void load()}>
        {text.refresh}
      </button>
      <label>
        {text.drafts}
        <select
          disabled={busy}
          value={current?.id ?? ""}
          onChange={(event) => {
            setStatus(undefined);
            openDraft(drafts.find(({ id }) => id === event.target.value));
          }}
        >
          <option value="">{text.create}</option>
          {drafts.map(({ id, content }) => (
            <option key={id} value={id}>
              {content.translations.en.title}
            </option>
          ))}
        </select>
      </label>
      <form key={formKey} onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend>
            {current ? `${text.version} ${current.version}` : text.create}
          </legend>
          <label>
            {text.severity}
            <select
              name="severity"
              defaultValue={current?.content.severity ?? "informational"}
            >
              {severities.map((severity) => (
                <option key={severity} value={severity}>
                  {text.levels[severity]}
                </option>
              ))}
            </select>
          </label>
          {(["en", "tr"] as const).map((locale) => (
            <fieldset key={locale}>
              <legend>{locale === "en" ? text.english : text.turkish}</legend>
              <label>
                {text.title}
                <input
                  name={`${locale}-title`}
                  required={locale === "en"}
                  maxLength={160}
                  defaultValue={current?.content.translations[locale]?.title}
                />
              </label>
              <label>
                {text.body}
                <textarea
                  name={`${locale}-body`}
                  required={locale === "en"}
                  maxLength={12000}
                  defaultValue={current?.content.translations[locale]?.body}
                />
              </label>
            </fieldset>
          ))}
          <button type="submit" value="preview">
            {text.preview}
          </button>
          <button type="submit" value="save">
            {text.save}
          </button>
        </fieldset>
      </form>
      {preview && (
        <article aria-label={text.preview}>
          <h3>{preview.title}</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{preview.body}</p>
        </article>
      )}
      {current && current.version > 1 && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadVersions()}
          >
            {text.history}
          </button>
          <ul>
            {versions.map(({ version, content }) => (
              <li key={version}>
                {text.version} {version}:{" "}
                {content.translations[language]?.title ??
                  content.translations.en.title}{" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void save({
                      action: "rollback",
                      id: current.id,
                      expectedVersion: current.version,
                      version,
                    })
                  }
                >
                  {text.rollback}
                </button>
              </li>
            ))}
          </ul>
          {moreVersions && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadVersions(versions.at(-1)?.version)}
            >
              {text.older}
            </button>
          )}
        </>
      )}
      {status && <p role="status">{text[status]}</p>}
      <AnnouncementAudience
        key={current?.id}
        language={language}
        draft={current}
      />
      {current && (
        <AnnouncementReport
          key={current.id}
          draft={current}
          language={language}
        />
      )}
    </section>
  );
}
