"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import type {
  OwnerActionChallenge,
  OwnerPrivacyStatus,
} from "@codomain/contracts/privacy";
import { createPanelApi } from "../../src/api-client";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Notice } from "../../src/components/ui/notice";

const api = createPanelApi();

export function OwnerPrivacy({
  csrfToken,
  onStatus,
}: {
  language?: string;
  csrfToken: string;
  onStatus: (status: OwnerPrivacyStatus) => void;
}) {
  const t = useTranslations("settings.privacy");
  const format = useFormatter();
  const [status, setStatus] = useState<OwnerPrivacyStatus>();
  const [challenge, setChallenge] = useState<OwnerActionChallenge>();
  const [notice, setNotice] = useState<"sent" | "unavailable" | "expired">();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const request = new AbortController();
    void api.GET("/api/v1/account/privacy", { signal: request.signal }).then(
      ({ data }) => {
        if (request.signal.aborted) return;
        if (!data) {
          setNotice("unavailable");
          return;
        }
        setStatus(data);
        onStatus(data);
      },
      () => {
        if (!request.signal.aborted) setNotice("unavailable");
      },
    );
    return () => request.abort();
  }, [onStatus]);
  const dueAt = status?.deletionDueAt;
  useEffect(() => {
    if (!dueAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [dueAt]);
  const purpose = dueAt ? "cancel-deletion" : "schedule-deletion";
  useEffect(() => {
    if (!challenge) return;
    const timer = window.setTimeout(
      () => {
        setChallenge(undefined);
        setNotice("expired");
      },
      Math.max(0, Date.parse(challenge.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [challenge]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setNotice(undefined);
    const params = { header: { "X-CSRF-Token": csrfToken } };
    try {
      if (challenge) {
        const { data } = await api.POST(
          "/api/v1/account/privacy/deletion/confirm",
          {
            params,
            body: {
              purpose,
              id: challenge.id,
              code: String(fields.get("code") ?? ""),
            },
          },
        );
        if (!data) {
          setNotice("unavailable");
          return;
        }
        form.reset();
        setChallenge(undefined);
        setStatus(data);
        setNow(Date.now());
        onStatus(data);
      } else {
        const { data } = await api.POST(
          "/api/v1/account/privacy/deletion/begin",
          {
            params,
            body:
              purpose === "cancel-deletion"
                ? { purpose }
                : {
                    purpose,
                    ...(status?.reauthentication === "password" && {
                      password: String(fields.get("password") ?? ""),
                    }),
                  },
          },
        );
        if (!data) {
          setNotice("unavailable");
          return;
        }
        form.reset();
        setChallenge(data);
        setNotice("sent");
      }
    } catch {
      setNotice("unavailable");
    } finally {
      setBusy(false);
    }
  }

  async function verifyGoogle() {
    setBusy(true);
    try {
      const { data } = await api.POST("/api/v1/account/google/start", {
        body: { kind: "login", remember: false },
      });
      if (data) window.location.assign(data.url);
      else setNotice("unavailable");
    } catch {
      setNotice("unavailable");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="owner-privacy" className="flex flex-col gap-3">
      <h2 id="owner-privacy" className="text-h3">
        {t("title")}
      </h2>
      {!status && !notice && <p role="status">{t("loading")}</p>}
      {status && (
        <>
          <p className="text-small text-muted">
            {status.administratorDeletion
              ? t("administratorPending")
              : dueAt
                ? t("pending")
                : t("description")}
          </p>
          {dueAt && (
            <p>
              {t("deadline")}:{" "}
              <time dateTime={dueAt}>
                {format.dateTime(new Date(dueAt), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </time>
              {" · "}
              {t("remaining", {
                days: Math.max(
                  0,
                  Math.ceil((Date.parse(dueAt) - now) / 86_400_000),
                ),
              })}
            </p>
          )}
          {status.administratorDeletion ? null : !dueAt &&
            status.reauthentication === "google" ? (
            <div>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => void verifyGoogle()}
              >
                {t("verifyGoogle")}
              </Button>
            </div>
          ) : (
            <form
              onSubmit={(event) => void submit(event)}
              className="flex flex-col items-start gap-3"
            >
              {challenge ? (
                <>
                  <Field label={t("code")}>
                    <Input
                      name="code"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      required
                    />
                  </Field>
                  <Button
                    type="submit"
                    variant={dueAt ? "primary" : "danger"}
                    disabled={busy}
                  >
                    {dueAt ? t("confirmCancellation") : t("confirmDeletion")}
                  </Button>
                </>
              ) : (
                <>
                  {!dueAt && status.reauthentication === "password" && (
                    <Field label={t("password")}>
                      <Input
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        required
                      />
                    </Field>
                  )}
                  <Button
                    type="submit"
                    variant={dueAt ? "primary" : "danger"}
                    disabled={busy}
                  >
                    {dueAt ? t("cancel") : t("request")}
                  </Button>
                </>
              )}
            </form>
          )}
        </>
      )}
      {notice && (
        <Notice tone={notice === "sent" ? "info" : "danger"}>
          {t(notice)}
        </Notice>
      )}
    </section>
  );
}
