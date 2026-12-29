"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  mailDeliveryPolicySchema,
  type MailDeliveryPolicy,
  type MailSubmissionHistory,
  type QuotaMailHistory,
} from "@codomain/contracts/mail-delivery";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Card } from "../../src/components/ui/card";
import { List, ListRow } from "../../src/components/ui/list";
import { fill, useAdminText } from "./use-admin-text";

const api = createPanelApi();
const policyRoute = "/api/v1/admin/mail/delivery-policy";
const quotaRoute = "/api/v1/admin/mail/quota";
const submissionRoute = "/api/v1/admin/mail/submissions";
const resendRoute = "/api/v1/admin/mail/quota/resend";
const maxResend = 50;
type Attempt = QuotaMailHistory[number] | MailSubmissionHistory[number];

export function MailDelivery() {
  const language = useLanguageValue();
  const text = useAdminText("mailDelivery");
  const templateNames = useAdminText("mailTemplateNames");
  const [policy, setPolicy] = useState<MailDeliveryPolicy>();
  const [attempts, setAttempts] = useState<Attempt[]>();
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
    } else {
      setAttempts(undefined);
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

  useEffect(() => {
    void refresh();
    // Load the delivery report once when the screen opens.
  }, []);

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

  async function resend(ids: string[]) {
    setBusy(true);
    setResendStatus(undefined);
    try {
      const { data } = await api.POST(resendRoute, {
        body: { ids },
      });
      if (!data) {
        setResendStatus("failed");
        return;
      }
      const queued = data.queued.length;
      setResendStatus({ queued, rejected: ids.length - queued });
      await readHistory();
    } catch {
      setResendStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  const eligible = (attempts ?? []).flatMap((attempt) =>
    "mailId" in attempt && attempt.resendable ? [attempt.mailId] : [],
  );

  return (
    <>
      <section
        aria-labelledby="mail-delivery-heading"
        className="grid min-w-0 gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h2 id="mail-delivery-heading">{text.title}</h2>
          <div className="flex flex-wrap items-center gap-x-4">
            {eligible.length > 0 && (
              <Button
                variant="link"
                disabled={busy}
                onClick={() => void resend(eligible.slice(0, maxResend))}
              >
                {text.resendEligible}
              </Button>
            )}
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => void refresh()}
            >
              {text.refresh}
            </Button>
          </div>
        </div>
        {eligible.length > 0 && (
          <p className="text-small text-muted">{text.resendHelp}</p>
        )}
        {historyFailed && <Notice tone="danger">{text.historyFailed}</Notice>}
        {attempts?.length === 0 && <p className="text-muted">{text.empty}</p>}
        {attempts && attempts.length > 0 && (
          <List aria-label={text.history}>
            {attempts.map((attempt) => {
              const quota = "mailId" in attempt ? attempt : undefined;
              const smtp = [
                attempt.responseCode,
                attempt.error && text.errors[attempt.error],
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <ListRow
                  key={attempt.attemptId}
                  className="flex-wrap items-center justify-between gap-3"
                >
                  <div className="grid min-w-0 flex-1 basis-64 gap-0.5">
                    <p className="font-semibold">
                      {attempt.template === "quota-notice"
                        ? attempt.type === "quota-warning"
                          ? text.quotaWarning
                          : text.quotaExhausted
                        : templateNames[attempt.template]}
                    </p>
                    <p className="break-words text-small text-muted">
                      {[
                        attempt.recipient,
                        text.states[attempt.status],
                        text.languages[attempt.language],
                        dates.format(new Date(attempt.startedAt)),
                        quota && quota.retryCount > 0
                          ? `${text.retryCount}: ${quota.retryCount}`
                          : undefined,
                        quota?.nextAttemptAt
                          ? `${text.nextAttempt}: ${dates.format(new Date(quota.nextAttemptAt))}`
                          : undefined,
                        smtp || undefined,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="break-all text-small text-muted">
                      <code>{attempt.messageId}</code>
                    </p>
                  </div>
                  {quota?.resendable ? (
                    <Button
                      disabled={busy}
                      aria-label={`${text.resendOne}: ${attempt.recipient} (${attempt.messageId})`}
                      onClick={() => void resend([quota.mailId])}
                    >
                      {text.resendOne}
                    </Button>
                  ) : (
                    quota && (
                      <span className="text-small text-muted">
                        {text.notResendable}
                      </span>
                    )
                  )}
                </ListRow>
              );
            })}
          </List>
        )}
        {resendStatus && (
          <Notice>
            {resendStatus === "failed"
              ? text.resendFailed
              : fill(text.resendResult, {
                  queued: resendStatus.queued,
                  rejected: resendStatus.rejected,
                })}
          </Notice>
        )}
      </section>
      {policy && (
        <section
          aria-labelledby="mail-policy-heading"
          className="grid min-w-0 gap-3"
        >
          <h2 id="mail-policy-heading">{text.policy}</h2>
          <Card padded>
            <form
              className="grid gap-4"
              key={`${policy.retryMinutes.join(",")}:${policy.retentionMonths}`}
              onSubmit={savePolicy}
            >
              <fieldset
                className="grid min-w-0 gap-4 border-0 p-0"
                disabled={busy}
              >
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <Field label={text.retries}>
                    <Input
                      name="retryMinutes"
                      aria-describedby="mail-retry-help"
                      defaultValue={policy.retryMinutes.join(", ")}
                    />
                  </Field>
                  <Field label={text.retention}>
                    <Input
                      name="retentionMonths"
                      type="number"
                      min={1}
                      max={24}
                      required
                      defaultValue={policy.retentionMonths}
                    />
                  </Field>
                </div>
                <p id="mail-retry-help" className="text-small text-muted">
                  {text.retryHelp}
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button variant="primary" type="submit">
                    {text.save}
                  </Button>
                </div>
              </fieldset>
            </form>
          </Card>
        </section>
      )}
      {policyStatus && <Notice>{text[policyStatus]}</Notice>}
    </>
  );
}
