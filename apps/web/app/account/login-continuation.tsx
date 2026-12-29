"use client";

import type { SignInResponse } from "@codomain/contracts/account";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Notice } from "../../src/components/ui/notice";

export type PendingLogin = Extract<SignInResponse, { status: string }>;
const api = createPanelApi();
export function LoginContinuation({
  pending,
  language,
  onContinue,
  onCancel,
}: {
  pending: PendingLogin;
  language: "en" | "tr";
  onContinue: (value: SignInResponse) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("auth");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (pending.status !== "otp-required") return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [pending.status]);

  async function send(action: "verify" | "resend" | "replace", value?: string) {
    setBusy(true);
    setMessage("");
    const headers = { "Accept-Language": language };
    try {
      const { data, error } =
        action === "verify"
          ? await api.POST("/api/v1/account/login/otp/verify", {
              headers,
              body: { code: value ?? "" },
            })
          : action === "resend"
            ? await api.POST("/api/v1/account/login/otp/resend", { headers })
            : await api.POST("/api/v1/account/login/sessions/replace", {
                headers,
                body: { id: value ?? "" },
              });
      if (data) onContinue(data);
      else setMessage(error?.message ?? t("continuation.failed"));
    } catch {
      setMessage(t("continuation.failed"));
    } finally {
      setBusy(false);
    }
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(
      "verify",
      String(new FormData(event.currentTarget).get("code") ?? ""),
    );
  }

  const wait = Math.ceil(
    (pending.status === "otp-required" ? pending.resendAt - now : 0) / 1000,
  );
  return (
    <section className="flex flex-col gap-[18px]">
      {message && <Notice tone="danger">{message}</Notice>}
      {pending.status === "otp-required" ? (
        <>
          <h1>{t("code.title")}</h1>
          <p className="text-muted">{t("code.body")}</p>
          <form onSubmit={verify} className="flex flex-col gap-[18px]">
            <Field label={t("code.label")}>
              <Input
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                required
              />
            </Field>
            <Button type="submit" variant="primary" fullWidth disabled={busy}>
              {t("code.verify")}
            </Button>
          </form>
          <Button
            fullWidth
            disabled={
              busy || now < pending.resendAt || now >= pending.expiresAt
            }
            onClick={() => void send("resend")}
          >
            {wait > 0 ? t("code.wait", { seconds: wait }) : t("code.resend")}
          </Button>
        </>
      ) : (
        <>
          <h1>{t("sessions.title")}</h1>
          <p className="text-muted">{t("sessions.body")}</p>
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {pending.sessions.map((session) => (
              <li key={session.id} className="flex flex-col gap-2 p-4">
                <span className="font-semibold">
                  {session.device ?? t("sessions.unknown")} ·{" "}
                  {session.browser ?? t("sessions.unknown")}
                </span>
                <span className="text-small text-muted">
                  {new Date(session.lastActivityAt).toLocaleString(language)}
                </span>
                <Button
                  disabled={busy}
                  onClick={() => void send("replace", session.id)}
                >
                  {t("sessions.replace")}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      <Button variant="link" disabled={busy} onClick={onCancel}>
        {t("back")}
      </Button>
    </section>
  );
}
