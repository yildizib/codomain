"use client";

import { useState, type FormEvent } from "react";
import type { AdminSmtpSettings } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Mail relay",
    local: "Bundled SMTP",
    external: "External SMTP",
    host: "SMTP host",
    port: "SMTP port",
    transport: "SMTP encryption",
    username: "SMTP username (optional)",
    password: "SMTP password",
    senderName: "Sender name",
    senderAddress: "Sender address",
    replyTo: "Reply-To address",
    timeout: "SMTP timeout (seconds)",
    submit: "Send test and activate",
    changed: "The tested settings are active.",
    failed:
      "The settings could not be activated. Check the details and try again.",
  },
  tr: {
    title: "Posta sunucusu",
    local: "Yerleşik SMTP",
    external: "Harici SMTP",
    host: "SMTP ana makinesi",
    port: "SMTP bağlantı noktası",
    transport: "SMTP şifrelemesi",
    username: "SMTP kullanıcı adı (isteğe bağlı)",
    password: "SMTP parolası",
    senderName: "Gönderen adı",
    senderAddress: "Gönderen adresi",
    replyTo: "Yanıt adresi",
    timeout: "SMTP zaman aşımı (saniye)",
    submit: "Sınama e-postası gönder ve etkinleştir",
    changed: "Sınanan ayarlar etkinleştirildi.",
    failed:
      "Ayarlar etkinleştirilemedi. Bilgileri kontrol edip yeniden deneyin.",
  },
};

export function SmtpSettings({ language }: { language: "en" | "tr" }) {
  const text = copy[language];
  const [external, setExternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"changed" | "failed">();

  async function replace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const read = (name: string) => String(fields.get(name) ?? "");
    const username = read("username");
    const password = read("password");
    const replyTo = read("replyTo").trim();
    const body = {
      connection: external
        ? {
            kind: "external",
            host: read("host").trim(),
            port: Number(read("port")),
            transport: read("transport") === "tls" ? "tls" : "starttls",
            ...(username || password ? { auth: { username, password } } : {}),
          }
        : { kind: "local" },
      sender: { name: read("senderName"), address: read("senderAddress") },
      connectionTimeoutMs: Number(read("timeout")) * 1000,
      ...(replyTo && { replyTo }),
    } satisfies AdminSmtpSettings;
    setBusy(true);
    setStatus(undefined);
    try {
      const { data } = await api.POST("/api/v1/admin/smtp", { body });
      setStatus(data?.status === "changed" ? "changed" : "failed");
      if (data?.status === "changed") {
        form.reset();
        setExternal(false);
      }
    } catch {
      setStatus("failed");
    } finally {
      const secret = form.elements.namedItem("password");
      if (secret instanceof HTMLInputElement) secret.value = "";
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="smtp-settings">
      <h2 id="smtp-settings">{text.title}</h2>
      <form onSubmit={replace}>
        <fieldset disabled={busy}>
          <label>
            {text.title}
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
                {text.password}
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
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
          <button type="submit">{text.submit}</button>
        </fieldset>
      </form>
      {status && <p role="status">{text[status]}</p>}
    </section>
  );
}
