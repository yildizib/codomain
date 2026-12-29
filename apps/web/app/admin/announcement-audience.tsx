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
import { Notice } from "../../src/components/ui/notice";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Select } from "../../src/components/ui/select";
import { Checkbox } from "../../src/components/ui/checkbox";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();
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
  draft,
}: {
  draft?: AnnouncementDraft | undefined;
}) {
  const language = useLanguageValue();
  const text = useAdminText("announcementAudience");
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
    <details className="rounded-card border border-line bg-surface p-[18px] desk:p-6">
      <summary className="min-h-11 cursor-pointer font-semibold">
        {text.title}
      </summary>
      <p className="mt-2 text-muted">{text.help}</p>
      <form
        className="mt-4 grid gap-4"
        onSubmit={submit}
        onChange={() => {
          setResult(undefined);
          setStatus(undefined);
        }}
      >
        <fieldset className="grid min-w-0 gap-3 border-0 p-0" disabled={busy}>
          <legend className="sr-only">{text.title}</legend>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <Field label={text.accounts}>
              <Input name="accounts" />
            </Field>
            <Field label={text.emails}>
              <Input name="emails" />
            </Field>
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <fieldset className="grid min-w-0 content-start gap-3 border-0 p-0">
              <legend className="mb-1 font-semibold">{text.status}</legend>
              {statuses.map((value) => (
                <Checkbox
                  key={value}
                  name="statuses"
                  value={value}
                  label={text.states[value]}
                />
              ))}
            </fieldset>
            <fieldset className="grid min-w-0 content-start gap-3 border-0 p-0">
              <legend className="mb-1 font-semibold">{text.language}</legend>
              {languages.map((value) => (
                <Checkbox
                  key={value}
                  name="languages"
                  value={value}
                  label={text.languages[value]}
                />
              ))}
            </fieldset>
          </div>
          {dateRanges.map((key) => (
            <fieldset
              className="grid min-w-0 gap-3 border-0 p-0 sm:grid-cols-2"
              key={key}
            >
              <legend className="mb-1 font-semibold sm:col-span-2">
                {text[key]}
              </legend>
              <Field label={text.from}>
                <Input type="datetime-local" name={`${key}-from`} />
              </Field>
              <Field label={text.through}>
                <Input type="datetime-local" name={`${key}-through`} />
              </Field>
            </fieldset>
          ))}
          {counts.map((key) => (
            <fieldset
              className="grid min-w-0 gap-3 border-0 p-0 sm:grid-cols-2"
              key={key}
            >
              <legend className="mb-1 font-semibold sm:col-span-2">
                {text[key]}
              </legend>
              <Field label={text.min}>
                <Input type="number" min={0} name={`${key}-min`} />
              </Field>
              <Field label={text.max}>
                <Input type="number" min={0} name={`${key}-max`} />
              </Field>
            </fieldset>
          ))}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            {percents.map((key) => (
              <Field key={key} label={text[key]}>
                <Input type="number" min={1} max={100} name={key} />
              </Field>
            ))}
            <Field label={text.usedMcpSince}>
              <Input type="datetime-local" name="usedMcpSince" />
            </Field>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" value="preview">
              {text.submit}
            </Button>
          </div>
          {draft && (
            <fieldset className="grid min-w-0 gap-3 border-0 p-0">
              <legend className="mb-1 font-semibold">
                {text.scheduleSettings}:{" "}
                {draft.content.translations[language]?.title ??
                  draft.content.translations.en.title}
              </legend>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <Field label={text.start}>
                  <Input type="datetime-local" name="startsAt" />
                </Field>
                <Field label={text.end}>
                  <Input type="datetime-local" name="endsAt" />
                </Field>
                <Field label={text.targeting}>
                  <Select name="targeting">
                    <option value="dynamic">{text.dynamic}</option>
                    <option value="static">{text.static}</option>
                  </Select>
                </Field>
              </div>
              {channels.map((channel) => (
                <Checkbox
                  key={channel}
                  name="channels"
                  value={channel}
                  defaultChecked={channel === "dashboard"}
                  label={text.channels[channel]}
                />
              ))}
              <fieldset className="grid min-w-0 gap-3 border-0 p-0">
                <legend className="mb-1 font-semibold">
                  {text.presentation}
                </legend>
                {placements.map((placement) => (
                  <Checkbox
                    key={placement}
                    name="placements"
                    value={placement}
                    defaultChecked={placement === "notification"}
                    label={text.placements[placement]}
                  />
                ))}
                <Checkbox
                  name="dismissBanner"
                  defaultChecked
                  label={text.dismissible.banner}
                />
                <Checkbox
                  name="dismissModal"
                  defaultChecked
                  label={text.dismissible.modal}
                />
              </fieldset>
              <div className="flex flex-wrap gap-3">
                <Button variant="primary" type="submit" value="schedule">
                  {text.schedule}
                </Button>
              </div>
            </fieldset>
          )}
        </fieldset>
      </form>
      {status && <Notice>{text[status]}</Notice>}
      {result && (
        <>
          <Notice>
            {text.matched}: {result.matched} · {text.dashboard}:{" "}
            {result.dashboard} · {text.email}: {result.email}
          </Notice>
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
