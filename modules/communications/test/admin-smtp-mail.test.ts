import { randomBytes } from "node:crypto";
import type { AdminSmtpSettings } from "@codomain/contracts/admin";
import nodemailer from "nodemailer";
import type { EntityManager } from "typeorm";
import { expect, it, vi } from "vitest";
import {
  createAdminSmtpMail,
  sendWithAdminSmtp,
  submitConfiguredMailWithReceipt,
  verifyConfiguredSmtp,
} from "../src/infrastructure/admin-smtp-mail.js";

vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn() } }));

it("uses the configured TLS transport and masks SMTP failure without falling back", async () => {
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

  const verify = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockRejectedValueOnce(new Error("SMTP unavailable"));
  vi.mocked(nodemailer.createTransport).mockReturnValue({
    close,
    sendMail,
    verify,
  } as unknown as ReturnType<typeof nodemailer.createTransport>);
  await expect(verifyConfiguredSmtp(settings)).resolves.toBeUndefined();
  expect(nodemailer.createTransport).toHaveBeenLastCalledWith(
    expect.objectContaining({ requireTLS: true, connectionTimeout: 2000 }),
  );
  await expect(verifyConfiguredSmtp(local)).rejects.toThrow("SMTP unavailable");
  expect(sendMail).toHaveBeenCalledTimes(3);
  expect(close).toHaveBeenCalledTimes(5);

  const message = { to: recipient, subject: "Test", text: "Body" };
  sendMail
    .mockRejectedValueOnce(
      Object.assign(new Error("private response"), {
        code: "EENVELOPE",
        responseCode: 451,
      }),
    )
    .mockRejectedValueOnce(
      Object.assign(new Error("private host"), { code: "EDNS" }),
    );
  await expect(
    submitConfiguredMailWithReceipt(local, message),
  ).resolves.toEqual({
    outcome: "transient",
    responseCode: 451,
  });
  await expect(
    submitConfiguredMailWithReceipt(local, message),
  ).resolves.toEqual({
    outcome: "transient",
    responseCode: null,
  });
});

it("records sanitized metadata for administrator test and verification messages", async () => {
  const insert = vi.fn();
  const update = vi.fn();
  const manager = {
    getRepository: () => ({ insert, update }),
  } as unknown as EntityManager;
  const submit = vi.fn().mockResolvedValue({
    accepted: ["admin@example.test"],
    response: "250 OK",
  });
  vi.mocked(nodemailer.createTransport).mockReturnValue({
    close: vi.fn(),
    sendMail: submit,
  } as unknown as ReturnType<typeof nodemailer.createTransport>);
  const smtp = createAdminSmtpMail(randomBytes(32), manager);
  const settings: AdminSmtpSettings = {
    connection: { kind: "local" },
    sender: { name: "Codomain", address: "sender@example.test" },
    connectionTimeoutMs: 1000,
  };
  const address = "admin@example.test";
  expect(await smtp.test(settings, address, "en")).toBe(true);
  expect(
    await smtp.deliverCode(settings, address, "tr", "413817", "support"),
  ).toBe(true);
  expect(
    await smtp.deliverCode(settings, address, "en", "256142", "action"),
  ).toBe(true);
  expect(insert.mock.calls.map(([row]) => row.template)).toEqual([
    "smtp-test",
    "admin-support-code",
    "admin-action-code",
  ]);
  expect(submit).toHaveBeenLastCalledWith(
    expect.objectContaining({
      messageId: insert.mock.calls[2]?.[0].messageId,
      text: expect.stringContaining("256142"),
    }),
  );
  expect(JSON.stringify(insert.mock.calls)).not.toMatch(
    /256142|413817|message during/,
  );
  expect(update).toHaveBeenLastCalledWith(
    expect.any(String),
    expect.objectContaining({
      status: "sent",
      responseCode: 250,
      error: null,
    }),
  );
});
