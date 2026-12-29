"use client";

import { useState, type FormEvent } from "react";
import {
  announcementContentSchema,
  type AnnouncementDraft,
  type AnnouncementDraftCommand,
} from "@codomain/contracts/announcements";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Textarea } from "../../src/components/ui/textarea";
import { Select } from "../../src/components/ui/select";
import { AdminSection } from "./admin-section";
import { useAdminText } from "./use-admin-text";
import { AnnouncementAudience } from "./announcement-audience";
import { AnnouncementReport } from "./announcement-report";

const api = createPanelApi();
const route = "/api/v1/admin/announcements";
const versionsRoute = "/api/v1/admin/announcements/versions";
const severities = announcementContentSchema.shape.severity.options;

export function AnnouncementDrafts() {
  const language = useLanguageValue();
  const text = useAdminText("announcementDrafts");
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
    <AdminSection id="announcement-drafts-heading" title={text.heading}>
      <Button type="button" disabled={busy} onClick={() => void load()}>
        {text.refresh}
      </Button>
      <Field label={text.drafts}>
        <Select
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
        </Select>
      </Field>
      <form className="grid gap-4" key={formKey} onSubmit={submit}>
        <fieldset className="grid min-w-0 gap-3 border-0 p-0" disabled={busy}>
          <legend className="mb-1 font-semibold">
            {current ? `${text.version} ${current.version}` : text.create}
          </legend>
          <Field label={text.severity}>
            <Select
              name="severity"
              defaultValue={current?.content.severity ?? "informational"}
            >
              {severities.map((severity) => (
                <option key={severity} value={severity}>
                  {text.levels[severity]}
                </option>
              ))}
            </Select>
          </Field>
          {(["en", "tr"] as const).map((locale) => (
            <fieldset className="grid min-w-0 gap-3 border-0 p-0" key={locale}>
              <legend className="mb-1 font-semibold">
                {locale === "en" ? text.english : text.turkish}
              </legend>
              <Field label={text.title}>
                <Input
                  name={`${locale}-title`}
                  required={locale === "en"}
                  maxLength={160}
                  defaultValue={current?.content.translations[locale]?.title}
                />
              </Field>
              <Field label={text.body}>
                <Textarea
                  name={`${locale}-body`}
                  required={locale === "en"}
                  maxLength={12000}
                  defaultValue={current?.content.translations[locale]?.body}
                />
              </Field>
            </fieldset>
          ))}
          <Button variant="primary" type="submit" value="preview">
            {text.preview}
          </Button>
          <Button variant="primary" type="submit" value="save">
            {text.save}
          </Button>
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
          <Button
            type="button"
            disabled={busy}
            onClick={() => void loadVersions()}
          >
            {text.history}
          </Button>
          <ul>
            {versions.map(({ version, content }) => (
              <li key={version}>
                {text.version} {version}:{" "}
                {content.translations[language]?.title ??
                  content.translations.en.title}{" "}
                <Button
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
                </Button>
              </li>
            ))}
          </ul>
          {moreVersions && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void loadVersions(versions.at(-1)?.version)}
            >
              {text.older}
            </Button>
          )}
        </>
      )}
      {status && <Notice>{text[status]}</Notice>}
      <AnnouncementAudience key={current?.id} draft={current} />
      {current && <AnnouncementReport key={current.id} draft={current} />}
    </AdminSection>
  );
}
