"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  announcementContentSchema,
  type AnnouncementDraft,
  type AnnouncementDraftCommand,
} from "@codomain/contracts/announcements";
import { announcementDraftListSchema } from "@codomain/contracts/announcements";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Card } from "../../src/components/ui/card";
import { List, ListRow } from "../../src/components/ui/list";
import { PageHeader } from "../../src/components/ui/page-header";
import { StatusMark } from "../../src/components/ui/status-mark";
import { Textarea } from "../../src/components/ui/textarea";
import { Select } from "../../src/components/ui/select";
import { useAdminText } from "./use-admin-text";
import { AnnouncementAudience } from "./announcement-audience";
import { AnnouncementReport } from "./announcement-report";

const api = createPanelApi();
const route = "/api/v1/admin/announcements";
const versionsRoute = "/api/v1/admin/announcements/versions";
const severities = announcementContentSchema.shape.severity.options;

type Live = { severity: string; title: string; body: string };

function readLive(form: HTMLFormElement, language: "en" | "tr"): Live {
  const fields = new FormData(form);
  const field = (name: string) => String(fields.get(name) ?? "").trim();
  const tr = { title: field("tr-title"), body: field("tr-body") };
  const shown = language === "tr" && (tr.title || tr.body) ? tr : undefined;
  return {
    severity: field("severity"),
    title: shown?.title ?? field("en-title"),
    body: shown?.body ?? field("en-body"),
  };
}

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
  const [live, setLive] = useState<Live>();
  const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium" });

  async function load() {
    setBusy(true);
    setStatus(undefined);
    try {
      const { data } = await api.GET(route);
      if (!data) {
        setStatus("failed");
        return;
      }
      const list = announcementDraftListSchema.safeParse(data);
      if (!list.success) {
        setStatus("failed");
        return;
      }
      setDrafts(list.data);
      if (current) openDraft(list.data.find(({ id }) => id === current.id));
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
    // Load the list once when the screen opens.
  }, []);

  function openDraft(draft?: AnnouncementDraft) {
    setCurrent(draft);
    setVersions([]);
    setMoreVersions(false);
    setPreview(undefined);
    setLive(
      draft && {
        severity: draft.content.severity,
        ...(draft.content.translations[language] ??
          draft.content.translations.en),
      },
    );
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
    <>
      <PageHeader
        title={text.title}
        action={
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              setStatus(undefined);
              openDraft(undefined);
            }}
          >
            {text.new}
          </Button>
        }
      />
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-6 desk:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Card padded>
          <form
            className="grid min-w-0 gap-4"
            key={formKey}
            onSubmit={submit}
            onChange={(event) => {
              setPreview(undefined);
              setLive(readLive(event.currentTarget, language));
            }}
          >
            <fieldset
              className="grid min-w-0 gap-4 border-0 p-0"
              disabled={busy}
            >
              <legend className="mb-1 font-semibold">
                {current ? `${text.version} ${current.version}` : text.create}
              </legend>
              <Field label={text.titleEn}>
                <Input
                  name="en-title"
                  required
                  maxLength={160}
                  defaultValue={current?.content.translations.en.title}
                />
              </Field>
              <Field label={text.titleTr}>
                <Input
                  name="tr-title"
                  maxLength={160}
                  defaultValue={current?.content.translations.tr?.title}
                />
              </Field>
              <Field label={text.bodyEn}>
                <Textarea
                  name="en-body"
                  required
                  maxLength={12000}
                  defaultValue={current?.content.translations.en.body}
                />
              </Field>
              <Field label={text.bodyTr}>
                <Textarea
                  name="tr-body"
                  maxLength={12000}
                  defaultValue={current?.content.translations.tr?.body}
                />
              </Field>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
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
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" type="submit" value="save">
                  {text.save}
                </Button>
                <Button variant="quiet" type="submit" value="preview">
                  {text.preview}
                </Button>
              </div>
            </fieldset>
          </form>
          {status && <Notice className="mt-4">{text[status]}</Notice>}
        </Card>
        <aside className="grid min-w-0 gap-3" aria-label={text.livePreview}>
          <h2 className="text-h3">{text.livePreview}</h2>
          <Card padded>
            <article
              aria-label={text.preview}
              className="grid min-w-0 gap-2 break-words"
            >
              {preview || live?.title || live?.body ? (
                <>
                  <p className="text-small text-muted">
                    {
                      text.levels[
                        severities.find((value) => value === live?.severity) ??
                          "informational"
                      ]
                    }
                  </p>
                  <h3>{(preview ?? live)?.title}</h3>
                  <p style={{ whiteSpace: "pre-wrap" }}>
                    {(preview ?? live)?.body}
                  </p>
                </>
              ) : (
                <p className="text-muted">{text.previewEmpty}</p>
              )}
            </article>
          </Card>
          <p className="text-small text-muted">{text.previewHelp}</p>
        </aside>
      </div>
      <section
        aria-labelledby="announcement-list-heading"
        className="grid gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="announcement-list-heading">{text.drafts}</h2>
          <Button variant="quiet" disabled={busy} onClick={() => void load()}>
            {text.refresh}
          </Button>
        </div>
        {drafts.length > 0 ? (
          <List>
            {drafts.map((draft) => (
              <ListRow
                key={draft.id}
                className="flex-wrap items-center justify-between gap-3"
              >
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <p className="font-semibold">
                    {draft.content.translations[language]?.title ??
                      draft.content.translations.en.title}
                  </p>
                  <p className="text-small text-muted">
                    {dateFormat.format(new Date(draft.updatedAt))} ·{" "}
                    {text.levels[draft.content.severity]}
                  </p>
                </div>
                <StatusMark kind="draft">
                  {text.draftState} · {text.version} {draft.version}
                </StatusMark>
                <Button
                  variant="quiet"
                  disabled={busy}
                  aria-current={current?.id === draft.id || undefined}
                  onClick={() => {
                    setStatus(undefined);
                    openDraft(draft);
                  }}
                >
                  {text.open}
                  <span className="sr-only">
                    {" "}
                    {draft.content.translations.en.title}
                  </span>
                </Button>
              </ListRow>
            ))}
          </List>
        ) : (
          <p className="text-muted">{text.listEmpty}</p>
        )}
      </section>
      {current && current.version > 1 && (
        <section className="grid gap-3">
          <div>
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => void loadVersions()}
            >
              {text.history}
            </Button>
          </div>
          {versions.length > 0 && (
            <List>
              {versions.map(({ version, content }) => (
                <ListRow
                  key={version}
                  className="flex-wrap items-center justify-between gap-3"
                >
                  <span className="min-w-0 flex-1">
                    {text.version} {version}:{" "}
                    {content.translations[language]?.title ??
                      content.translations.en.title}
                  </span>
                  <Button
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
                </ListRow>
              ))}
            </List>
          )}
          {moreVersions && (
            <div>
              <Button
                variant="quiet"
                disabled={busy}
                onClick={() => void loadVersions(versions.at(-1)?.version)}
              >
                {text.older}
              </Button>
            </div>
          )}
        </section>
      )}
      <AnnouncementAudience key={current?.id} draft={current} />
      {current && <AnnouncementReport key={current.id} draft={current} />}
    </>
  );
}
