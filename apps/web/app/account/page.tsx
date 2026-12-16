"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import type { SignInResponse } from "@codomain/contracts/account";
import { createPanelApi } from "../../src/api-client";
import {
  readCustomerLanguage,
  rememberCustomerLanguage,
} from "../../src/customer-language";
import { AppearanceControl } from "../appearance";
import { CustomerOnboarding } from "./customer-onboarding";
import { CustomerOverview } from "./customer-overview";
import { CustomerProfile } from "./customer-profile";
import { CustomerNotifications } from "./customer-notifications";
import { CustomerAnnouncements } from "./customer-announcements";
import { CustomerActivity } from "./customer-activity";
import { NotificationPreferences } from "./notification-preferences";
import { OwnerPrivacy } from "./owner-privacy";
import type { OwnerPrivacyStatus } from "@codomain/contracts/privacy";
import { OwnerExports } from "./owner-exports";
import { LoginContinuation, type PendingLogin } from "./login-continuation";
import { SecuritySettings } from "./security-settings";

const api = createPanelApi();

const copy = {
  en: {
    title: "Your Codomain account",
    google: "Continue with Google",
    googleDenied:
      "Google sign-in could not continue. Sign in to your existing account before linking it.",
    googleLinked: "Google was linked to your account.",
    remember: "Remember me",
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
    navigation: "Customer navigation",
    overview: "Overview",
    guide: "Getting started",
    settings: "Account settings",
    createSite: "Create a site",
    assistants: "Assistant credentials",
    usage: "Usage",
    logout: "Sign out",
    unavailable: "The account service is temporarily unavailable.",
  },
  tr: {
    title: "Codomain hesabınız",
    google: "Google ile devam et",
    googleDenied:
      "Google ile giriş tamamlanamadı. Bağlamadan önce mevcut hesabınızla giriş yapın.",
    googleLinked: "Google hesabınız bağlandı.",
    remember: "Beni hatırla",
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
    navigation: "Müşteri menüsü",
    overview: "Genel bakış",
    guide: "Başlangıç rehberi",
    settings: "Hesap ayarları",
    createSite: "Site oluştur",
    assistants: "Asistan erişim anahtarları",
    usage: "Kullanım",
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
  const [privacyStatus, setPrivacyStatus] = useState<OwnerPrivacyStatus>();
  const dashboardReadOnly =
    !privacyStatus ||
    Boolean(privacyStatus.deletionDueAt) ||
    privacyStatus.suspended;
  const [policies, setPolicies] = useState<Policies>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingLogin>();
  const [securityVersion, setSecurityVersion] = useState(0);
  const [overviewVersion, setOverviewVersion] = useState(0);
  const labels = copy[language];
  const headers = { "Accept-Language": language };

  useEffect(() => {
    const pending = new AbortController();
    const requested = new URLSearchParams(window.location.search).get(
      "language",
    );
    const prefs =
      requested === "en" || requested === "tr"
        ? requested
        : readCustomerLanguage();
    if (requested === "en" || requested === "tr")
      rememberCustomerLanguage(requested);
    setLanguage(prefs);
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const action = fragment.get("action");
    if (action === "verify-email" || action === "reset-password") {
      setMode(action);
      setToken(fragment.get("token") ?? "");
      window.history.replaceState(null, "", window.location.pathname);
    }
    const google = fragment.get("google");
    if (google) {
      window.history.replaceState(null, "", window.location.pathname);
      const messages = copy[prefs === "tr" ? "tr" : "en"];
      if (google === "otp-required") {
        const expiresAt = Number(fragment.get("expiresAt"));
        const resendAt = Number(fragment.get("resendAt"));
        if (expiresAt > 0 && resendAt > 0)
          setPending({ status: "otp-required", expiresAt, resendAt });
      } else if (google === "session-limit") {
        void api
          .GET("/api/v1/account/login/sessions", { signal: pending.signal })
          .then(({ data }) => {
            if (!pending.signal.aborted) setPending(data);
          })
          .catch(() => {
            if (!pending.signal.aborted) setNotice(messages.googleDenied);
          });
      } else if (google === "linked") setNotice(messages.googleLinked);
      else if (google !== "issued") setNotice(messages.googleDenied);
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
    const refreshOverview = () => setOverviewVersion((version) => version + 1);
    const refresh = () => {
      setSecurityVersion((version) => version + 1);
      refreshOverview();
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
    events.addEventListener("jobs.changed", refreshOverview);
    events.addEventListener("notifications.changed", () => {
      setSecurityVersion((version) => version + 1);
      refreshOverview();
    });
    return () => {
      pending.abort();
      events.close();
    };
  }, [verified]);

  function acceptSignIn(data: SignInResponse) {
    if ("verified" in data) {
      setSession(data);
      setPending(undefined);
    } else {
      setPending(data);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");
    const remember = fields.has("remember");
    setBusy(true);
    setNotice("");
    try {
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      if (
        submitter?.getAttribute("value") === "google" &&
        (mode === "register" || mode === "login")
      ) {
        if (
          mode === "register" &&
          (!policies || !fields.has("terms") || !fields.has("privacy"))
        ) {
          form.reportValidity();
          return;
        }
        const { data, error } = await api.POST("/api/v1/account/google/start", {
          headers,
          body:
            mode === "register" && policies
              ? {
                  kind: "register",
                  remember,
                  registration: { language, policies },
                }
              : { kind: "login", remember },
        });
        if (data) window.location.assign(data.url);
        else setNotice(error?.message ?? labels.unavailable);
        return;
      }
      switch (mode) {
        case "login": {
          const { data, error } = await api.POST("/api/v1/account/login", {
            headers,
            body: { email, password, remember },
          });
          if (data) acceptSignIn(data);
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
      <div className="customer-preferences">
        {!session?.verified && (
          <label>
            {labels.language}{" "}
            <select
              value={language}
              onChange={(event) => {
                const selected =
                  event.currentTarget.value === "tr" ? "tr" : "en";
                setLanguage(selected);
                rememberCustomerLanguage(selected);
              }}
            >
              <option value="en">English</option>
              <option value="tr">Türkçe</option>
            </select>
          </label>
        )}
        <AppearanceControl language={language} />
      </div>
      {notice && <p role="status">{notice}</p>}
      {pending && (
        <LoginContinuation
          pending={pending}
          language={language}
          onContinue={acceptSignIn}
          onCancel={() => setPending(undefined)}
        />
      )}
      {session && (
        <>
          <p>{session.verified ? labels.dashboard : labels.pending}</p>
          {session.verified && privacyStatus?.suspended && (
            <p role="status">
              {language === "tr"
                ? "Hesabınız askıya alındı. Kontrol panelini görüntüleyebilir ve verilerinizi dışa aktarabilirsiniz."
                : "Your account is suspended. You can view your Dashboard and export your data."}
            </p>
          )}
          {session.verified && (
            <nav className="customer-navigation" aria-label={labels.navigation}>
              <a href="#customer-overview">{labels.overview}</a>
              {!dashboardReadOnly && (
                <>
                  <a href="#customer-onboarding">{labels.guide}</a>
                  <Link href="/sites">{labels.createSite}</Link>
                  <Link href="/account/assistants">{labels.assistants}</Link>
                </>
              )}
              <Link href="/account/usage">{labels.usage}</Link>
              <a href="#account-settings">{labels.settings}</a>
            </nav>
          )}
          <button type="button" disabled={busy} onClick={() => void logout()}>
            {labels.logout}
          </button>
          {session.verified && (
            <>
              <CustomerAnnouncements
                key={`announcements:${session.csrfToken}`}
                language={language}
                csrfToken={session.csrfToken}
                refresh={overviewVersion}
                readOnly={dashboardReadOnly}
              />
              <CustomerOverview
                key={session.csrfToken}
                language={language}
                refresh={overviewVersion}
              />
              <CustomerActivity
                key={session.csrfToken}
                language={language}
                refresh={overviewVersion}
              />
              <CustomerNotifications
                key={session.csrfToken}
                language={language}
                csrfToken={session.csrfToken}
                refresh={overviewVersion}
                readOnly={dashboardReadOnly}
              />
              {!dashboardReadOnly && (
                <CustomerOnboarding
                  key={session.csrfToken}
                  language={language}
                  csrfToken={session.csrfToken}
                />
              )}
              <div id="account-settings">
                <OwnerPrivacy
                  key={session.csrfToken}
                  language={language}
                  csrfToken={session.csrfToken}
                  onStatus={setPrivacyStatus}
                />
                <OwnerExports
                  key={session.csrfToken}
                  language={language}
                  csrfToken={session.csrfToken}
                />
                {!dashboardReadOnly && (
                  <>
                    <NotificationPreferences
                      key={session.csrfToken}
                      language={language}
                      csrfToken={session.csrfToken}
                    />
                    <CustomerProfile
                      key={session.csrfToken}
                      language={language}
                      csrfToken={session.csrfToken}
                      onLanguage={setLanguage}
                    />
                    <SecuritySettings
                      language={language}
                      csrfToken={session.csrfToken}
                      refresh={securityVersion}
                      onSignedOut={() => setSession(undefined)}
                    />
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}
      {!pending && (!session || !session.verified || fromEmailLink) && (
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
              {(mode === "login" || mode === "register") && (
                <label>
                  <input type="checkbox" name="remember" /> {labels.remember}
                </label>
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
              {(mode === "login" || mode === "register") && (
                <button
                  type="submit"
                  value="google"
                  formNoValidate
                  disabled={busy || (mode === "register" && !policies)}
                >
                  {labels.google}
                </button>
              )}
            </form>
          )}
        </>
      )}
    </main>
  );
}
