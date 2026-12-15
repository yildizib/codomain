"use client";

import type { SignInResponse } from "@codomain/contracts/account";
import { useEffect, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";

export type PendingLogin = Extract<SignInResponse, { status: string }>;
const api = createPanelApi();
const text = {
  en: {
    code: "Email sign-in code",
    verify: "Verify code",
    resend: "Resend code",
    sessions: "Choose a session to end before signing in",
    unknown: "Unknown device",
    replace: "End session and sign in",
    cancel: "Back to sign in",
    unavailable: "The sign-in request could not be completed.",
  },
  tr: {
    code: "E-posta giriş kodu",
    verify: "Kodu doğrula",
    resend: "Kodu yeniden gönder",
    sessions: "Giriş yapmadan önce sonlandırılacak bir oturum seçin",
    unknown: "Bilinmeyen cihaz",
    replace: "Oturumu sonlandır ve giriş yap",
    cancel: "Girişe dön",
    unavailable: "Giriş isteği tamamlanamadı.",
  },
};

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
  const labels = text[language];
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
      else setMessage(error?.message ?? labels.unavailable);
    } catch {
      setMessage(labels.unavailable);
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

  return (
    <section>
      {message && <p role="status">{message}</p>}
      {pending.status === "otp-required" ? (
        <>
          <form onSubmit={verify}>
            <label>
              {labels.code}{" "}
              <input
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                required
              />
            </label>
            <button disabled={busy}>{labels.verify}</button>
          </form>
          <button
            type="button"
            disabled={
              busy || now < pending.resendAt || now >= pending.expiresAt
            }
            onClick={() => void send("resend")}
          >
            {labels.resend}
            {now < pending.resendAt
              ? ` (${Math.ceil((pending.resendAt - now) / 1000)}s)`
              : ""}
          </button>
        </>
      ) : (
        <>
          <h2>{labels.sessions}</h2>
          <ul>
            {pending.sessions.map((session) => (
              <li key={session.id}>
                {session.device ?? labels.unknown} ·{" "}
                {session.browser ?? labels.unknown} ·{" "}
                {new Date(session.lastActivityAt).toLocaleString(language)}{" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void send("replace", session.id)}
                >
                  {labels.replace}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <button type="button" disabled={busy} onClick={onCancel}>
        {labels.cancel}
      </button>
    </section>
  );
}
