import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  adminSmtpSettingsSchema,
  type AdminSmtpSettings,
} from "@codomain/contracts/admin";
import { createAdminSmtpSettingsCipher } from "../src/infrastructure/admin-smtp-settings.js";

const external: AdminSmtpSettings = {
  connection: {
    kind: "external",
    host: "mail.example.test",
    port: 587,
    transport: "starttls",
    auth: { username: "fixture", password: "fixture-secret" },
  },
  sender: { name: "Codomain", address: "notify@example.test" },
  replyTo: "support@example.test",
  connectionTimeoutMs: 5000,
};

describe("administrator SMTP settings", () => {
  it("authenticates and encrypts the entire configuration with a fresh nonce", () => {
    const cipher = createAdminSmtpSettingsCipher(randomBytes(32));
    const encrypted = cipher.seal(external);

    expect(encrypted).not.toContain("fixture-secret");
    expect(encrypted).not.toContain("mail.example.test");
    expect(cipher.seal(external)).not.toBe(encrypted);
    expect(cipher.open(encrypted)).toEqual(external);

    const data = Buffer.from(encrypted.slice(3), "base64url");
    const lastByte = data.length - 1;
    data.writeUInt8(data.readUInt8(lastByte) ^ 1, lastByte);
    expect(() => cipher.open(`v1.${data.toString("base64url")}`)).toThrow(
      "Unable to open encrypted SMTP configuration.",
    );
    expect(() =>
      createAdminSmtpSettingsCipher(randomBytes(32)).open(encrypted),
    ).toThrow("Unable to open encrypted SMTP configuration.");
  });

  it("accepts the bundled relay without credentials and rejects injected headers", () => {
    const local = {
      ...external,
      connection: { kind: "local" },
    };
    expect(adminSmtpSettingsSchema.safeParse(local).success).toBe(true);
    expect(
      adminSmtpSettingsSchema.safeParse({
        ...local,
        sender: { ...local.sender, name: "Sender\r\nBcc: other@example.test" },
      }).success,
    ).toBe(false);
  });
});
