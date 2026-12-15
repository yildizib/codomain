"use client";

import { useState, type FormEvent } from "react";
import type { AdminSmtpSettings } from "@codomain/contracts/admin";
import Link from "next/link";
import { createPanelApi } from "../../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Administrator setup",
    signIn: "Administrator sign-in",
    language: "Language",
    token: "Bootstrap token",
    continue: "Continue to setup",
    email: "Administrator email",
    password: "Administrator password",
    smtp: "Mail relay",
    local: "Bundled SMTP",
    external: "External SMTP",
    host: "SMTP host",
    port: "SMTP port",
    transport: "SMTP encryption",
    username: "SMTP username",
    smtpPassword: "SMTP password",
    senderName: "Sender name",
    senderAddress: "Sender address",
    replyTo: "Reply-To address",
    timeout: "SMTP timeout (seconds)",
    test: "Test SMTP and send code",
    smtpTestFailed: "SMTP test failed. Check the settings and try again.",
    deliveryFailed:
      "Delivery could not be confirmed. If the email arrives, enter its code.",
    verify: "Verify email and finish",
    code: "Email verification code",
    error:
      "The request could not be completed. Check the details and try again.",
    recovery: "Save these recovery codes. They will only be shown once.",
  },
  tr: {
    title: "Yönetici kurulumu",
    signIn: "Yönetici girişi",
    language: "Dil",
    token: "Kurulum anahtarı",
    continue: "Kuruluma devam et",
    email: "Yönetici e-posta adresi",
    password: "Yönetici parolası",
    smtp: "Posta sunucusu",
    local: "Yerleşik SMTP",
    external: "Harici SMTP",
    host: "SMTP ana makinesi",
    port: "SMTP bağlantı noktası",
    transport: "SMTP şifrelemesi",
    username: "SMTP kullanıcı adı",
    smtpPassword: "SMTP parolası",
    senderName: "Gönderen adı",
    senderAddress: "Gönderen adresi",
    replyTo: "Yanıt adresi",
    timeout: "SMTP zaman aşımı (saniye)",
    test: "SMTP’yi sına ve kod gönder",
    smtpTestFailed: "SMTP sınaması başarısız oldu. Ayarları kontrol edin.",
    deliveryFailed:
      "Teslimat doğrulanamadı. E-posta ulaşırsa içindeki kodu girin.",
    verify: "E-postayı doğrula ve bitir",
    code: "E-posta doğrulama kodu",
    error: "İşlem tamamlanamadı. Bilgileri kontrol edip yeniden deneyin.",
    recovery:
      "Kurtarma kodlarını kaydedin. Kodlar yalnızca bir kez gösterilir.",
  },
};

export default function AdminSetupPage() {
  const [language, setLanguage] = useState<"en" | "tr">("en");
  const [step, setStep] = useState<"claim" | "prepare" | "verify" | "done">(
    "claim",
  );
  const [external, setExternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<
    "error" | "smtpTestFailed" | "deliveryFailed"
  >();
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const text = copy[language];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "");
    setBusy(true);
    setStatus(undefined);
    try {
      if (step === "claim") {
        const { data } = await api.POST("/api/v1/admin/setup/claim", {
          body: { token: read("token").trim() },
        });
        if (data?.accepted) setStep("prepare");
        else setStatus("error");
      } else if (step === "prepare") {
        const username = read("username");
        const replyTo = read("replyTo").trim();
        const smtp = {
          connection: external
            ? {
                kind: "external",
                host: read("host").trim(),
                port: Number(read("port")),
                transport: read("transport") === "tls" ? "tls" : "starttls",
                ...(username
                  ? { auth: { username, password: read("smtpPassword") } }
                  : {}),
              }
            : { kind: "local" },
          sender: { name: read("senderName"), address: read("senderAddress") },
          connectionTimeoutMs: Number(read("timeout")) * 1000,
          ...(replyTo ? { replyTo } : {}),
        } satisfies AdminSmtpSettings;
        const { data } = await api.POST("/api/v1/admin/setup/prepare", {
          body: {
            email: read("email"),
            password: read("password"),
            language,
            smtp,
          },
        });
        if (!data) setStatus("error");
        else if (data.status === "smtp-test-failed")
          setStatus("smtpTestFailed");
        else {
          setStep("verify");
          if (data.status === "code-delivery-failed")
            setStatus("deliveryFailed");
        }
      } else if (step === "verify") {
        const { data } = await api.POST("/api/v1/admin/setup/finish", {
          body: { code: read("code").trim() },
        });
        if (data) {
          setRecoveryCodes(data.recoveryCodes);
          setStep("done");
        } else setStatus("error");
      }
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main lang={language}>
      <h1>{text.title}</h1>
      <Link href="/admin">{text.signIn}</Link>
      <label>
        {text.language}
        <select
          value={language}
          onChange={(event) =>
            setLanguage(event.target.value === "tr" ? "tr" : "en")
          }
        >
          <option value="en">English</option>
          <option value="tr">Türkçe</option>
        </select>
      </label>
      {status && <p role="alert">{text[status]}</p>}
      {step === "done" ? (
        <>
          <p>{text.recovery}</p>
          <ol>
            {recoveryCodes.map((code) => (
              <li key={code}>
                <code>{code}</code>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <form key={step} onSubmit={submit}>
          <fieldset disabled={busy}>
            {step === "claim" && (
              <>
                <label>
                  {text.token}
                  <input
                    name="token"
                    type="password"
                    required
                    autoComplete="off"
                  />
                </label>
                <button>{text.continue}</button>
              </>
            )}
            {step === "prepare" && (
              <>
                <label>
                  {text.email}
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                  />
                </label>
                <label>
                  {text.password}
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                  />
                </label>
                <label>
                  {text.smtp}
                  <select
                    value={external ? "external" : "local"}
                    onChange={(event) =>
                      setExternal(event.target.value === "external")
                    }
                  >
                    <option value="local">{text.local}</option>
                    <option value="external">{text.external}</option>
                  </select>
                </label>
                {external && (
                  <>
                    <label>
                      {text.host}
                      <input name="host" required />
                    </label>
                    <label>
                      {text.port}
                      <input
                        name="port"
                        type="number"
                        min={1}
                        max={65535}
                        defaultValue={587}
                        required
                      />
                    </label>
                    <label>
                      {text.transport}
                      <select name="transport">
                        <option value="starttls">STARTTLS</option>
                        <option value="tls">TLS</option>
                      </select>
                    </label>
                    <label>
                      {text.username}
                      <input name="username" autoComplete="off" />
                    </label>
                    <label>
                      {text.smtpPassword}
                      <input
                        name="smtpPassword"
                        type="password"
                        autoComplete="off"
                      />
                    </label>
                  </>
                )}
                <label>
                  {text.senderName}
                  <input name="senderName" defaultValue="Codomain" required />
                </label>
                <label>
                  {text.senderAddress}
                  <input name="senderAddress" type="email" required />
                </label>
                <label>
                  {text.replyTo}
                  <input name="replyTo" type="email" />
                </label>
                <label>
                  {text.timeout}
                  <input
                    name="timeout"
                    type="number"
                    min={1}
                    max={60}
                    defaultValue={10}
                    required
                  />
                </label>
                <button>{text.test}</button>
              </>
            )}
            {step === "verify" && (
              <>
                <label>
                  {text.code}
                  <input
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    required
                  />
                </label>
                <button>{text.verify}</button>
              </>
            )}
          </fieldset>
        </form>
      )}
    </main>
  );
}
