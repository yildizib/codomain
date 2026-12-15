"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();

const copy = {
  en: {
    title: "Your Codomain account",
    register: "Create account",
    login: "Sign in",
    resend: "Resend verification",
    "reset-request": "Forgot password?",
    "verify-email": "Verify email",
    "reset-password": "Set new password",
    email: "Email",
    password: "Password",
    terms: "I accept the terms",
    privacy: "I accept the privacy policy",
    language: "Language",
    accepted: "If this address is eligible, check your email for a link.",
    registered: "Check your email to verify your account.",
    verified: "Email verified.",
    reset: "Password changed. Sign in again.",
    pending: "Verify your email to access the dashboard.",
    dashboard: "Dashboard access is active.",
    logout: "Sign out",
    unavailable: "The account service is temporarily unavailable.",
  },
  tr: {
    title: "Codomain hesabınız",
    register: "Hesap oluştur",
    login: "Giriş yap",
    resend: "Doğrulamayı yeniden gönder",
    "reset-request": "Parolanızı mı unuttunuz?",
    "verify-email": "E-postayı doğrula",
    "reset-password": "Yeni parola belirle",
    email: "E-posta",
    password: "Parola",
    terms: "Kullanım koşullarını kabul ediyorum",
    privacy: "Gizlilik politikasını kabul ediyorum",
    language: "Dil",
    accepted: "Bu adres uygunsa bağlantı için e-postanızı kontrol edin.",
    registered: "Hesabınızı doğrulamak için e-postanızı kontrol edin.",
    verified: "E-posta doğrulandı.",
    reset: "Parola değiştirildi. Tekrar giriş yapın.",
    pending: "Kontrol paneline erişmek için e-postanızı doğrulayın.",
    dashboard: "Kontrol paneli erişiminiz açık.",
    logout: "Çıkış yap",
    unavailable: "Hesap hizmeti geçici olarak kullanılamıyor.",
  },
};

type Mode =
  | "register"
  | "login"
  | "resend"
  | "reset-request"
  | "verify-email"
  | "reset-password";
type Session = { verified: boolean; csrfToken: string };
type Policies = { terms: string; privacy: string };

export default function AccountPage() {
  const [language, setLanguage] = useState<"en" | "tr">("en");
  const [mode, setMode] = useState<Mode>("login");
  const [token, setToken] = useState("");
  const [session, setSession] = useState<Session>();
  const [policies, setPolicies] = useState<Policies>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const labels = copy[language];
  const headers = { "Accept-Language": language };

  useEffect(() => {
    const pending = new AbortController();
    const prefs = window.localStorage.getItem("codomain-language");
    if (prefs === "tr" || prefs === "en") setLanguage(prefs);
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const action = fragment.get("action");
    if (action === "verify-email" || action === "reset-password") {
      setMode(action);
      setToken(fragment.get("token") ?? "");
      window.history.replaceState(null, "", window.location.pathname);
    }
    void api
      .GET("/api/v1/account/session", { signal: pending.signal })
      .then(({ data }) => {
        if (!pending.signal.aborted) setSession(data);
      })
      .catch(() => undefined);
    void api
      .GET("/api/v1/account/policies", { signal: pending.signal })
      .then(({ data }) => {
        if (!pending.signal.aborted) setPolicies(data);
      })
      .catch(() => undefined);
    return () => pending.abort();
  }, []);

  const verified = session?.verified === true;
  useEffect(() => {
    if (!verified) return;
    const pending = new AbortController();
    const events = new EventSource("/api/v1/events");
    const refresh = () => {
      void api
        .GET("/api/v1/account/session", { signal: pending.signal })
        .then(({ data }) => {
          if (!pending.signal.aborted) setSession(data);
        })
        .catch(() => {
          if (!pending.signal.aborted) setSession(undefined);
        });
    };
    events.addEventListener("refresh", refresh);
    events.addEventListener("error", refresh);
    return () => {
      pending.abort();
      events.close();
    };
  }, [verified]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");
    setBusy(true);
    setNotice("");
    try {
      switch (mode) {
        case "login": {
          const { data, error } = await api.POST("/api/v1/account/login", {
            headers,
            body: { email, password },
          });
          if (data) setSession(data);
          else setNotice(error?.message ?? labels.unavailable);
          break;
        }
        case "register": {
          if (!policies || !fields.get("terms") || !fields.get("privacy"))
            return;
          const { error } = await api.POST("/api/v1/account/register", {
            headers,
            body: { email, password, language, policies },
          });
          setNotice(error?.message ?? labels.registered);
          break;
        }
        case "resend":
        case "reset-request": {
          const path =
            mode === "resend"
              ? "/api/v1/account/verification/resend"
              : "/api/v1/account/password-reset/request";
          const { error } = await api.POST(path, { headers, body: { email } });
          setNotice(error?.message ?? labels.accepted);
          break;
        }
        case "verify-email": {
          const { error } = await api.POST(
            "/api/v1/account/verification/consume",
            { headers, body: { token } },
          );
          if (!error) {
            setToken("");
            setMode("login");
            const { data } = await api.GET("/api/v1/account/session", {
              headers,
            });
            setSession(data);
          }
          setNotice(error?.message ?? labels.verified);
          break;
        }
        case "reset-password": {
          const { error } = await api.POST(
            "/api/v1/account/password-reset/consume",
            { headers, body: { token, password } },
          );
          if (!error) {
            setToken("");
            setMode("login");
            setSession(undefined);
          }
          setNotice(error?.message ?? labels.reset);
          break;
        }
      }
      form.reset();
    } catch {
      setNotice(labels.unavailable);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (!session) return;
    setBusy(true);
    try {
      const { error } = await api.POST("/api/v1/account/logout", {
        headers,
        params: { header: { "X-CSRF-Token": session.csrfToken } },
      });
      if (error) setNotice(error.message);
      else setSession(undefined);
    } catch {
      setNotice(labels.unavailable);
    } finally {
      setBusy(false);
    }
  }

  const fromEmailLink = mode === "verify-email" || mode === "reset-password";
  const needsPassword =
    mode === "login" || mode === "register" || mode === "reset-password";

  return (
    <main lang={language}>
      <h1>{labels.title}</h1>
      <label>
        {labels.language}{" "}
        <select
          value={language}
          onChange={(event) => {
            const selected = event.currentTarget.value === "tr" ? "tr" : "en";
            setLanguage(selected);
            window.localStorage.setItem("codomain-language", selected);
          }}
        >
          <option value="en">English</option>
          <option value="tr">Türkçe</option>
        </select>
      </label>
      {notice && <p role="status">{notice}</p>}
      {session && (
        <>
          <p>{session.verified ? labels.dashboard : labels.pending}</p>
          <button type="button" disabled={busy} onClick={() => void logout()}>
            {labels.logout}
          </button>
        </>
      )}
      {(!session || !session.verified || fromEmailLink) && (
        <>
          <nav>
            {(session
              ? (["resend"] as const)
              : (["register", "login", "reset-request", "resend"] as const)
            ).map((entry) => (
              <button
                type="button"
                key={entry}
                disabled={busy}
                onClick={() => {
                  setMode(entry);
                  setNotice("");
                }}
              >
                {labels[entry]}
              </button>
            ))}
          </nav>
          {(!session || mode === "resend" || fromEmailLink) && (
            <form key={mode} onSubmit={(event) => void submit(event)}>
              <h2>{labels[mode]}</h2>
              {!fromEmailLink && (
                <label>
                  {labels.email}{" "}
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    required
                  />
                </label>
              )}
              {needsPassword && (
                <label>
                  {labels.password}{" "}
                  <input
                    name="password"
                    type="password"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    required
                  />
                </label>
              )}
              {mode === "register" && (
                <>
                  <label>
                    <input type="checkbox" name="terms" required />{" "}
                    {labels.terms} ({policies?.terms})
                  </label>
                  <label>
                    <input type="checkbox" name="privacy" required />{" "}
                    {labels.privacy} ({policies?.privacy})
                  </label>
                </>
              )}
              <button
                type="submit"
                disabled={
                  busy ||
                  (fromEmailLink && !token) ||
                  (mode === "register" && !policies)
                }
              >
                {labels[mode]}
              </button>
            </form>
          )}
        </>
      )}
    </main>
  );
}
