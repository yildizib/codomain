"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";
import { NotificationRetention } from "./notification-retention";
import { Administrators } from "./administrators";
import { AdminSupport } from "./support";
import { Suspensions } from "./suspensions";
import { ExportRestrictions } from "./export-restrictions";
import { AdministrativeActions } from "./administrative-actions";
import { ScopedRecovery } from "./scoped-recovery";
import { OperatorHealth } from "./operator-health";
import { SmtpSettings } from "./smtp-settings";
import { MailDelivery } from "./mail-delivery";
import { MailTemplates } from "./mail-templates";
import { AnnouncementDrafts } from "./announcement-drafts";
import { Maintenance } from "./maintenance";
import { Limits } from "./limits";

const api = createPanelApi();
const copy = {
  en: {
    title: "Administrator sign-in",
    setup: "Set up Codomain",
    email: "Administrator email",
    password: "Password",
    recovery: "Use a recovery code",
    recoveryCode: "Recovery code",
    signIn: "Sign in",
    verify: "Verify email code",
    code: "Email sign-in code",
    resend: "Resend code",
    restart: "Start again",
    active: "Administrator access is active.",
    logout: "Sign out",
    saveCodes: "Save these recovery codes now. They are shown only once.",
    saved: "I saved my recovery codes",
    failed: "Sign-in could not continue. Check your credentials or try again.",
    unavailable:
      "Email is unavailable. You can use a recovery code to sign in.",
  },
  tr: {
    title: "Yönetici girişi",
    setup: "Codomain’i kur",
    email: "Yönetici e-posta adresi",
    password: "Parola",
    recovery: "Kurtarma kodu kullan",
    recoveryCode: "Kurtarma kodu",
    signIn: "Giriş yap",
    verify: "E-posta kodunu doğrula",
    code: "E-posta giriş kodu",
    resend: "Kodu yeniden gönder",
    restart: "Baştan başla",
    active: "Yönetici erişimi açık.",
    logout: "Çıkış yap",
    saveCodes:
      "Kurtarma kodlarını şimdi kaydedin. Kodlar yalnızca bir kez gösterilir.",
    saved: "Kurtarma kodlarımı kaydettim",
    failed:
      "Giriş tamamlanamadı. Bilgilerinizi kontrol edin veya yeniden deneyin.",
    unavailable:
      "E-posta kullanılamıyor. Giriş için kurtarma kodu kullanabilirsiniz.",
  },
};

export default function AdminSignInPage() {
  const [language, setLanguage] = useState<"en" | "tr">("en");
  const [step, setStep] = useState<"login" | "otp" | "active">("login");
  const [recovery, setRecovery] = useState(false);
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[]>();
  const [supportActive, setSupportActive] = useState(false);
  const [status, setStatus] = useState<"failed" | "unavailable">();
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const text = copy[language];

  useEffect(() => {
    let mounted = true;
    void api
      .GET("/api/v1/admin/session")
      .then(({ data }) => {
        if (data?.accepted && mounted) setStep("active");
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (seconds < 1) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "");
    setBusy(true);
    setStatus(undefined);
    try {
      if (step === "login") {
        const { data } = await api.POST("/api/v1/admin/login", {
          body: {
            email: read("email"),
            password: read("password"),
            ...(recovery ? { recoveryCode: read("recovery").trim() } : {}),
          },
        });
        if (data?.status === "signed-in") setStep("active");
        else if (data?.status === "otp-required") {
          setStep("otp");
          setSeconds(60);
        } else
          setStatus(
            data?.status === "mail-unavailable" ? "unavailable" : "failed",
          );
      } else if (step === "otp") {
        const { data } = await api.POST("/api/v1/admin/login/verify", {
          body: { code: read("code") },
        });
        if (data?.accepted) {
          setNewRecoveryCodes(data.recoveryCodes);
          setStep("active");
        } else setStatus("failed");
      } else {
        const { data } = await api.POST("/api/v1/admin/logout");
        if (data?.accepted) {
          setRecovery(false);
          setNewRecoveryCodes(undefined);
          setSupportActive(false);
          setStep("login");
        } else setStatus("failed");
      }
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setStatus(undefined);
    try {
      const { data, response } = await api.POST("/api/v1/admin/login/resend");
      if (data?.status === "otp-required") setSeconds(60);
      else if (data?.status === "mail-unavailable") {
        setSeconds(60);
        setStatus("unavailable");
      } else {
        const retryAfter = Number(response.headers.get("Retry-After"));
        if (response.status === 429 && retryAfter > 0) setSeconds(retryAfter);
        setStatus("failed");
      }
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main lang={language}>
      <h1>{text.title}</h1>
      <select
        aria-label="Language / Dil"
        value={language}
        onChange={(event) =>
          setLanguage(event.target.value === "tr" ? "tr" : "en")
        }
      >
        <option value="en">English</option>
        <option value="tr">Türkçe</option>
      </select>
      {step === "login" && <Link href="/admin/setup">{text.setup}</Link>}
      {status && <p role="alert">{text[status]}</p>}
      <form key={step} onSubmit={submit}>
        <fieldset disabled={busy}>
          {step === "login" && (
            <>
              <label>
                {text.email}
                <input
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                />
              </label>
              <label>
                {text.password}
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={recovery}
                  onChange={(event) => setRecovery(event.target.checked)}
                />
                {text.recovery}
              </label>
              {recovery && (
                <label>
                  {text.recoveryCode}
                  <input
                    name="recovery"
                    type="password"
                    autoComplete="off"
                    required
                  />
                </label>
              )}
              <button>{text.signIn}</button>
            </>
          )}
          {step === "otp" && (
            <>
              <label>
                {text.code}
                <input
                  name="code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  autoComplete="one-time-code"
                  required
                />
              </label>
              <button>{text.verify}</button>
              <button
                type="button"
                disabled={seconds > 0}
                onClick={() => void resend()}
              >
                {text.resend}
                {seconds > 0 && ` (${seconds})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatus(undefined);
                  setStep("login");
                }}
              >
                {text.restart}
              </button>
            </>
          )}
          {step === "active" && (
            <>
              <p>{text.active}</p>
              <button>{text.logout}</button>
            </>
          )}
        </fieldset>
      </form>
      {step === "active" && (
        <>
          {newRecoveryCodes && (
            <section aria-labelledby="admin-recovery-codes">
              <h2 id="admin-recovery-codes">{text.saveCodes}</h2>
              <ul>
                {newRecoveryCodes.map((code) => (
                  <li key={code}>
                    <code>{code}</code>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setNewRecoveryCodes(undefined)}
              >
                {text.saved}
              </button>
            </section>
          )}
          <AdminSupport language={language} onActive={setSupportActive} />
          {!supportActive && (
            <>
              <Administrators language={language} />
              <Suspensions language={language} />
              <ExportRestrictions language={language} />
              <AdministrativeActions language={language} />
              <ScopedRecovery language={language} />
              <OperatorHealth language={language} />
              <SmtpSettings language={language} />
              <MailDelivery language={language} />
              <MailTemplates language={language} />
              <AnnouncementDrafts language={language} />
              <Maintenance language={language} />
              <Limits language={language} />
              <NotificationRetention language={language} />
            </>
          )}
        </>
      )}
    </main>
  );
}
