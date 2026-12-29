"use client";

import type {
  SessionManagement,
  SignInActivity,
} from "@codomain/contracts/account";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";
import { Button } from "../../src/components/ui/button";
import { Card } from "../../src/components/ui/card";
import { Checkbox } from "../../src/components/ui/checkbox";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";

const api = createPanelApi();

/** `language` is kept only so the old account page compiles. */
export function SecuritySettings({
  csrfToken,
  refresh,
  onSignedOut,
}: {
  language?: "en" | "tr";
  csrfToken: string;
  refresh: number;
  onSignedOut: () => void;
}) {
  const t = useTranslations("settings.security");
  const locale = useLocale();
  const format = useFormatter();
  const [data, setData] = useState<SessionManagement>();
  const [history, setHistory] = useState<SignInActivity>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const headers = { "Accept-Language": locale, "X-CSRF-Token": csrfToken };
  const when = (value: string | number) =>
    format.dateTime(new Date(value), {
      dateStyle: "medium",
      timeStyle: "short",
    });
  const place = (...parts: (string | null | undefined)[]) =>
    parts.map((part) => part ?? t("unknown")).join(" · ");
  useEffect(() => {
    const pending = new AbortController();
    void api
      .GET("/api/v1/account/sessions", { signal: pending.signal })
      .then(({ data: sessions }) => {
        if (!pending.signal.aborted) setData(sessions);
      })
      .catch(() => undefined);
    void api
      .GET("/api/v1/account/sign-in-activity", { signal: pending.signal })
      .then(({ data: activity }) => {
        if (!pending.signal.aborted) setHistory(activity);
      })
      .catch(() => undefined);
    return () => pending.abort();
  }, [csrfToken, refresh]);

  async function update(action: "otp" | "revoke" | "link", input?: string) {
    setBusy(true);
    setMessage("");
    try {
      if (action === "link") {
        const result = await api.POST("/api/v1/account/google/start", {
          headers,
          body: { kind: "link", password: input ?? "" },
        });
        if (result.data) window.location.assign(result.data.url);
        else setMessage(result.error?.message ?? t("unavailable"));
        return;
      }
      const response =
        action === "otp"
          ? await api.POST("/api/v1/account/otp/settings", {
              headers,
              body: { enabled: !data?.loginOtpEnabled },
            })
          : await api.POST("/api/v1/account/sessions/revoke", {
              headers,
              body: { id: input ?? "" },
            });
      if (response.error) {
        setMessage(response.error.message);
        return;
      }
      if (action === "otp" || input === data?.currentId) onSignedOut();
      else
        setData(
          (current) =>
            current && {
              ...current,
              sessions: current.sessions.filter(({ id }) => id !== input),
            },
        );
    } catch {
      setMessage(t("unavailable"));
    } finally {
      setBusy(false);
    }
  }

  function link(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void update(
      "link",
      String(new FormData(form).get("currentPassword") ?? ""),
    );
    form.reset();
  }

  return (
    <section className="flex flex-col gap-6" aria-labelledby="security-title">
      <h2 id="security-title" className="text-h3">
        {t("title")}
      </h2>
      {message && <Notice tone="danger">{message}</Notice>}
      {data && (
        <>
          <Card padded>
            <Checkbox
              label={t("otp")}
              hint={t("otpHint")}
              checked={data.loginOtpEnabled}
              disabled={busy}
              onChange={() => void update("otp")}
            />
          </Card>
          <div className="flex flex-col gap-3">
            <h3 className="text-h4">{t("sessions")}</h3>
            <List>
              {data.sessions.map((session) => (
                <ListRow key={session.id}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {place(session.device, session.browser)}
                      {session.id === data.currentId && ` · ${t("current")}`}
                    </p>
                    <p className="text-small text-muted">
                      {place(session.ip)} · {when(session.lastActivityAt)}
                    </p>
                  </div>
                  <Button
                    disabled={busy}
                    onClick={() => void update("revoke", session.id)}
                  >
                    {t("end")}
                  </Button>
                </ListRow>
              ))}
            </List>
          </div>
        </>
      )}
      {history && (
        <>
          {history.alerts.length > 0 && (
            <div className="flex flex-col gap-3">
              <h3 className="text-h4">{t("alerts")}</h3>
              <List>
                {history.alerts.map((alert) => (
                  <ListRow key={alert.id}>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{t(alert.kind)}</p>
                      <p className="text-small text-muted">
                        {when(alert.recordedAt)} ·{" "}
                        {place(alert.ip, alert.device, alert.browser)}
                      </p>
                    </div>
                  </ListRow>
                ))}
              </List>
            </div>
          )}
          <div className="flex flex-col gap-3">
            <h3 className="text-h4">{t("history")}</h3>
            <List>
              {history.activity.map((item) => (
                <ListRow key={item.id}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {t(item.outcome)} ·{" "}
                      {item.method === "google"
                        ? "Google"
                        : t("passwordMethod")}
                    </p>
                    <p className="text-small text-muted">
                      {when(item.recordedAt)} ·{" "}
                      {place(item.ip, item.device, item.browser)}
                    </p>
                  </div>
                </ListRow>
              ))}
            </List>
          </div>
        </>
      )}
      <form onSubmit={link} className="flex flex-col gap-3">
        <h3 className="text-h4">{t("googleTitle")}</h3>
        <p className="text-small text-muted">{t("googleHint")}</p>
        <Field label={t("password")}>
          <Input
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        <div>
          <Button type="submit" disabled={busy}>
            {t("link")}
          </Button>
        </div>
      </form>
    </section>
  );
}
