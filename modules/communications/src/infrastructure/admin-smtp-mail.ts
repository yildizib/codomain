import type { AdminSmtpSettings } from "@codomain/contracts/admin";
import nodemailer from "nodemailer";
import { createAdminSmtpSettingsCipher } from "./admin-smtp-settings.js";

export async function sendWithAdminSmtp(
  settings: AdminSmtpSettings,
  message: { to: string; subject: string; text: string },
): Promise<boolean> {
  const outcome = await submitConfiguredMail(settings, message).catch(() => {
    throw new Error("Unable to send administrator email.");
  });
  return outcome === "sent";
}

export async function submitConfiguredMail(
  settings: AdminSmtpSettings,
  message: { to: string; subject: string; text: string; messageId?: string },
): Promise<"sent" | "failed" | "transient"> {
  const { connection, connectionTimeoutMs, sender, replyTo } = settings;
  const options =
    connection.kind === "local"
      ? { host: "smtp", port: 25, ignoreTLS: true }
      : {
          host: connection.host,
          port: connection.port,
          secure: connection.transport === "tls",
          requireTLS: connection.transport === "starttls",
          auth: connection.auth
            ? {
                user: connection.auth.username,
                pass: connection.auth.password,
              }
            : undefined,
        };
  const mail = nodemailer.createTransport({
    ...options,
    disableFileAccess: true,
    disableUrlAccess: true,
    connectionTimeout: connectionTimeoutMs,
    greetingTimeout: connectionTimeoutMs,
    socketTimeout: connectionTimeoutMs,
  });
  try {
    const result = await mail.sendMail({ ...message, from: sender, replyTo });
    return result.accepted.length === 1 ? "sent" : "failed";
  } catch (error) {
    if (error instanceof Error && "code" in error) {
      const response = "responseCode" in error ? error.responseCode : undefined;
      if (typeof response === "number" && response >= 400 && response < 500)
        return "transient";
      if (
        error.code === "EDNS" ||
        ("command" in error && error.command === "CONN")
      )
        return "transient";
      return "failed";
    }
    throw new Error("Unable to submit configured SMTP email.");
  } finally {
    mail.close();
  }
}

export function createAdminSmtpMail(key: Buffer) {
  const { seal } = createAdminSmtpSettingsCipher(key);
  function send(
    settings: AdminSmtpSettings,
    to: string,
    subject: string,
    text: string,
  ) {
    return sendWithAdminSmtp(settings, { to, subject, text });
  }

  return {
    seal,
    test: (
      settings: AdminSmtpSettings,
      email: string,
      language: "en" | "tr",
    ) =>
      language === "tr"
        ? send(
            settings,
            email,
            "Codomain SMTP testi",
            "Codomain bu iletiyi yönetici kurulumu sırasında SMTP'yi sınamak için gönderdi.",
          )
        : send(
            settings,
            email,
            "Codomain SMTP test",
            "Codomain sent this message to test SMTP during administrator setup.",
          ),
    deliverCode: (
      settings: AdminSmtpSettings,
      email: string,
      language: "en" | "tr",
      code: string,
      purpose: "sign-in" | "support" = "sign-in",
    ) =>
      language === "tr"
        ? send(
            settings,
            email,
            purpose === "support"
              ? "Codomain destek oturumu kodu"
              : "Codomain yönetici doğrulama kodu",
            `Doğrulama kodunuz: ${code}. Kod 5 dakika geçerlidir.`,
          )
        : send(
            settings,
            email,
            purpose === "support"
              ? "Codomain support session code"
              : "Codomain administrator verification code",
            `Your verification code is ${code}. It expires in 5 minutes.`,
          ),
  };
}
