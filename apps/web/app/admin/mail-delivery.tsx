"use client";

import { useState, type FormEvent } from "react";
import {
  mailDeliveryPolicySchema,
  type MailDeliveryPolicy,
  type MailSubmissionHistory,
  type QuotaMailHistory,
} from "@codomain/contracts/mail-delivery";
import { createPanelApi } from "../../src/api-client";
import { mailDeliveryCopy, mailTemplates } from "./mail-delivery-copy";

const api = createPanelApi();
const policyRoute = "/api/v1/admin/mail/delivery-policy";
const quotaRoute = "/api/v1/admin/mail/quota";
const submissionRoute = "/api/v1/admin/mail/submissions";
const resendRoute = "/api/v1/admin/mail/quota/resend";
const maxSelections = 50;
type Attempt = QuotaMailHistory[number] | MailSubmissionHistory[number];

export function MailDelivery({ language }: { language: "en" | "tr" }) {
  const text = mailDeliveryCopy[language];
  const [policy, setPolicy] = useState<MailDeliveryPolicy>();
  const [attempts, setAttempts] = useState<Attempt[]>();
  const [selection, setSelection] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [policyStatus, setPolicyStatus] = useState<
    "saved" | "invalid" | "policyFailed"
  >();
  const [resendStatus, setResendStatus] = useState<
    { queued: number; rejected: number } | "failed"
  >();
  const dates = new Intl.DateTimeFormat(language, {
    dateStyle: "short",
    timeStyle: "short",
  });

  async function readHistory() {
    setHistoryFailed(false);
    const [quota, submissions] = await Promise.allSettled([
      api.GET(quotaRoute),
      api.GET(submissionRoute),
    ]);
    if (
      quota.status === "fulfilled" &&
      quota.value.data &&
      submissions.status === "fulfilled" &&
      submissions.value.data
    ) {
      setAttempts(
        [...quota.value.data, ...submissions.value.data].sort((first, second) =>
          second.startedAt.localeCompare(first.startedAt),
        ),
      );
      setSelection([]);
    } else {
      setAttempts(undefined);
      setSelection([]);
      setHistoryFailed(true);
    }
  }

  async function refresh() {
    setBusy(true);
    setPolicyStatus(undefined);
    setResendStatus(undefined);
    try {
      await Promise.all([
        readHistory(),
        api.GET(policyRoute).then(
          ({ data }) => {
            if (data) setPolicy(data);
            else setPolicyStatus("policyFailed");
          },
          () => setPolicyStatus("policyFailed"),
        ),
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function savePolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const intervals = String(fields.get("retryMinutes") ?? "").trim();
    const input = mailDeliveryPolicySchema.safeParse({
      retryMinutes: intervals
        ? intervals
            .split(",")
            .map((value) => (/^\d+$/.test(value.trim()) ? Number(value) : NaN))
        : [],
      retentionMonths: Number(fields.get("retentionMonths")),
    });
    if (!input.success) {
      setPolicyStatus("invalid");
      return;
    }
    setBusy(true);
    setPolicyStatus(undefined);
    try {
      const { data } = await api.POST(policyRoute, { body: input.data });
      if (data) setPolicy(data);
      setPolicyStatus(data ? "saved" : "policyFailed");
    } catch {
      setPolicyStatus("policyFailed");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setResendStatus(undefined);
    try {
      const { data } = await api.POST(resendRoute, {
        body: { ids: selection },
      });
      if (!data) {
        setResendStatus("failed");
        return;
      }
      const queued = data.queued.length;
      setResendStatus({ queued, rejected: selection.length - queued });
      await readHistory();
    } catch {
      setResendStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="mail-delivery-heading">
      <h2 id="mail-delivery-heading">{text.title}</h2>
      <button type="button" disabled={busy} onClick={() => void refresh()}>
        {text.refresh}
      </button>
      {policy && (
        <form
          key={`${policy.retryMinutes.join(",")}:${policy.retentionMonths}`}
          onSubmit={savePolicy}
        >
          <fieldset disabled={busy}>
            <legend>{text.policy}</legend>
            <label>
              {text.retries}
              <input
                name="retryMinutes"
                aria-describedby="mail-retry-help"
                defaultValue={policy.retryMinutes.join(", ")}
              />
            </label>
            <p id="mail-retry-help">{text.retryHelp}</p>
            <label>
              {text.retention}
              <input
                name="retentionMonths"
                type="number"
                min={1}
                max={24}
                required
                defaultValue={policy.retentionMonths}
              />
            </label>
            <button type="submit">{text.save}</button>
          </fieldset>
        </form>
      )}
      {policyStatus && <p role="status">{text[policyStatus]}</p>}
      {historyFailed && <p role="alert">{text.historyFailed}</p>}
      {attempts?.length === 0 && <p>{text.empty}</p>}
      {attempts && attempts.length > 0 && (
        <>
          <p id="mail-resend-help">{text.resendHelp}</p>
          <div
            role="region"
            aria-label={text.history}
            tabIndex={0}
            style={{ overflowX: "auto" }}
          >
            <table>
              <caption>{text.history}</caption>
              <thead>
                <tr>
                  <th scope="col">{text.select}</th>
                  <th scope="col">{text.recipient}</th>
                  <th scope="col">{text.template}</th>
                  <th scope="col">{text.language}</th>
                  <th scope="col">{text.status}</th>
                  <th scope="col">{text.started}</th>
                  <th scope="col">{text.finished}</th>
                  <th scope="col">{text.retryCount}</th>
                  <th scope="col">{text.nextAttempt}</th>
                  <th scope="col">{text.smtp}</th>
                  <th scope="col">{text.messageId}</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((attempt) => {
                  const quota = "mailId" in attempt ? attempt : undefined;
                  const selected = quota && selection.includes(quota.mailId);
                  return (
                    <tr key={attempt.attemptId}>
                      <td>
                        {quota?.resendable && (
                          <input
                            type="checkbox"
                            checked={selected === true}
                            aria-label={`${text.select}: ${attempt.recipient} (${attempt.messageId})`}
                            disabled={
                              busy ||
                              (!selected && selection.length >= maxSelections)
                            }
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setSelection((ids) =>
                                checked
                                  ? [...ids, quota.mailId]
                                  : ids.filter((id) => id !== quota.mailId),
                              );
                            }}
                          />
                        )}
                      </td>
                      <td>{attempt.recipient}</td>
                      <td>
                        {attempt.template === "quota-notice"
                          ? attempt.type === "quota-warning"
                            ? text.quotaWarning
                            : text.quotaExhausted
                          : mailTemplates[attempt.template][language]}
                      </td>
                      <td>{text.languages[attempt.language]}</td>
                      <td>{text.states[attempt.status]}</td>
                      <td>
                        <time dateTime={attempt.startedAt}>
                          {dates.format(new Date(attempt.startedAt))}
                        </time>
                      </td>
                      <td>
                        {attempt.finishedAt
                          ? dates.format(new Date(attempt.finishedAt))
                          : "—"}
                      </td>
                      <td>{quota?.retryCount ?? "—"}</td>
                      <td>
                        {quota?.nextAttemptAt
                          ? dates.format(new Date(quota.nextAttemptAt))
                          : "—"}
                      </td>
                      <td>
                        {[
                          attempt.responseCode,
                          attempt.error && text.errors[attempt.error],
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </td>
                      <td>
                        <code>{attempt.messageId}</code>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            disabled={busy || selection.length === 0}
            aria-describedby="mail-resend-help"
            onClick={() => void resend()}
          >
            {text.resend}
          </button>
        </>
      )}
      {resendStatus && (
        <p role="status">
          {resendStatus === "failed"
            ? text.resendFailed
            : text.resendResult(resendStatus.queued, resendStatus.rejected)}
        </p>
      )}
    </section>
  );
}
