import { randomBytes } from "node:crypto";
import type { AdminSmtpSettings } from "@codomain/contracts/admin";
import nodemailer from "nodemailer";
import { expect, it, vi } from "vitest";
import {
  createAdminSmtpMail,
  sendWithAdminSmtp,
} from "../src/infrastructure/admin-smtp-mail.js";

vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn() } }));

it("uses only the configured TLS transport and reports a masked SMTP failure without a fallback", async () => {
  const close = vi.fn();
  const sendMail = vi
    .fn()
    .mockResolvedValueOnce({ accepted: ["operator@example.test"] })
    .mockRejectedValueOnce(
      Object.assign(new Error("SMTP credentials"), { code: "EAUTH" }),
    )
    .mockRejectedValueOnce(new Error("private data"));
  vi.mocked(nodemailer.createTransport).mockReturnValue({
    close,
    sendMail,
  } as unknown as ReturnType<typeof nodemailer.createTransport>);
  const settings: AdminSmtpSettings = {
    connection: {
      kind: "external",
      host: "mail.example.test",
      port: 587,
      transport: "starttls",
      auth: { username: "fixture", password: "mail-password" },
    },
    sender: { name: "Codomain", address: "notify@example.test" },
    connectionTimeoutMs: 5000,
  };
  const mail = createAdminSmtpMail(randomBytes(32));
  const recipient = "operator@example.test";
  expect(await mail.test(settings, recipient, "tr")).toBe(true);
  expect(nodemailer.createTransport).toHaveBeenLastCalledWith(
    expect.objectContaining({
      host: "mail.example.test",
      port: 587,
      secure: false,
      requireTLS: true,
      disableFileAccess: true,
      disableUrlAccess: true,
    }),
  );
  expect(sendMail).toHaveBeenLastCalledWith(
    expect.objectContaining({ subject: "Codomain SMTP testi" }),
  );
  expect(await mail.deliverCode(settings, recipient, "en", "123456")).toBe(
    false,
  );
  expect(nodemailer.createTransport).toHaveBeenCalledTimes(2);
  const local: AdminSmtpSettings = {
    ...settings,
    connection: { kind: "local" },
  };
  await expect(
    sendWithAdminSmtp(local, { to: recipient, subject: "Test", text: "Body" }),
  ).rejects.toThrow("Unable to send administrator email.");
  expect(nodemailer.createTransport).toHaveBeenLastCalledWith(
    expect.objectContaining({ host: "smtp", port: 25 }),
  );
  expect(close).toHaveBeenCalledTimes(3);
});
