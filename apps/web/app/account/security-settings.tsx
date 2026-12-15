"use client";

import type {
  SessionManagement,
  SignInActivity,
} from "@codomain/contracts/account";
import { useEffect, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Security and active sessions",
    enable: "Require an email code at sign-in",
    disable: "Stop requiring an email code at sign-in",
    signInAgain:
      "Changing this setting ends your active sessions. Sign in again to continue.",
    revoke: "End session",
    current: "This session",
    unknown: "Unknown",
    link: "Link Google to this account",
    password: "Current password",
    unavailable: "Security settings could not be updated.",
    history: "Sign-in history",
    alerts: "Security alerts",
    "new-device": "New device signed in",
    "password-failures": "Repeated failed password attempts",
    success: "Signed in",
    "incorrect-password": "Incorrect password",
    "incorrect-otp": "Incorrect email code",
    passwordMethod: "Password",
  },
  tr: {
    title: "Güvenlik ve etkin oturumlar",
    enable: "Girişte e-posta kodu iste",
    disable: "Girişte e-posta kodu isteme",
    signInAgain:
      "Bu ayarı değiştirmek etkin oturumlarınızı sonlandırır. Devam etmek için yeniden giriş yapın.",
    revoke: "Oturumu sonlandır",
    current: "Bu oturum",
    unknown: "Bilinmiyor",
    link: "Google hesabını bağla",
    password: "Geçerli parola",
    unavailable: "Güvenlik ayarları güncellenemedi.",
    history: "Giriş geçmişi",
    alerts: "Güvenlik uyarıları",
    "new-device": "Yeni cihazla giriş yapıldı",
    "password-failures": "Tekrarlanan başarısız parola denemeleri",
    success: "Giriş yapıldı",
    "incorrect-password": "Yanlış parola",
    "incorrect-otp": "Yanlış e-posta kodu",
    passwordMethod: "Parola",
  },
};

export function SecuritySettings({
  language,
  csrfToken,
  refresh,
  onSignedOut,
}: {
  language: "en" | "tr";
  csrfToken: string;
  refresh: number;
  onSignedOut: () => void;
}) {
  const labels = copy[language];
  const [data, setData] = useState<SessionManagement>();
  const [history, setHistory] = useState<SignInActivity>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const headers = { "Accept-Language": language, "X-CSRF-Token": csrfToken };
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
        else setMessage(result.error?.message ?? labels.unavailable);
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
      setMessage(labels.unavailable);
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
    <section>
      <h2>{labels.title}</h2>
      {message && <p role="status">{message}</p>}
      {data && (
        <>
          <p>{labels.signInAgain}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void update("otp")}
          >
            {data.loginOtpEnabled ? labels.disable : labels.enable}
          </button>
          <ul>
            {data.sessions.map((session) => (
              <li key={session.id}>
                {session.id === data.currentId && (
                  <strong>{labels.current} · </strong>
                )}
                {session.device ?? labels.unknown} ·{" "}
                {session.browser ?? labels.unknown} ·{" "}
                {session.ip ?? labels.unknown} ·{" "}
                {new Date(session.lastActivityAt).toLocaleString(language)}{" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void update("revoke", session.id)}
                >
                  {labels.revoke}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {history && (
        <>
          <h3>{labels.alerts}</h3>
          <ul>
            {history.alerts.map((alert) => (
              <li key={alert.id}>
                {labels[alert.kind]} ·{" "}
                {new Date(alert.recordedAt).toLocaleString(language)} ·{" "}
                {alert.ip} · {alert.device} · {alert.browser}
              </li>
            ))}
          </ul>
          <h3>{labels.history}</h3>
          <ul>
            {history.activity.map((item) => (
              <li key={item.id}>
                {new Date(item.recordedAt).toLocaleString(language)} ·{" "}
                {item.method === "google" ? "Google" : labels.passwordMethod} ·{" "}
                {labels[item.outcome]} · {item.ip} · {item.device} ·{" "}
                {item.browser}
              </li>
            ))}
          </ul>
        </>
      )}
      <form onSubmit={link}>
        <label>
          {labels.password}{" "}
          <input
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <button disabled={busy}>{labels.link}</button>
      </form>
    </section>
  );
}
