import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  adminSmtpSettingsSchema,
  type AdminSmtpSettings,
} from "@codomain/contracts/admin";

const envelopeVersion = "v1";
const settingsPurpose = Buffer.from("codomain:admin-smtp-settings:v1");
const nonceLength = 12;
const tagLength = 16;

export function createAdminSmtpSettingsCipher(key: Buffer) {
  if (key.length !== 32)
    throw new Error("SMTP configuration requires a 256-bit encryption key.");

  return {
    seal(settings: AdminSmtpSettings): string {
      const parsed = adminSmtpSettingsSchema.safeParse(settings);
      if (!parsed.success) throw new Error("Invalid SMTP configuration.");
      const nonce = randomBytes(nonceLength);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(settingsPurpose);
      const ciphertext = Buffer.concat([
        cipher.update(JSON.stringify(parsed.data), "utf8"),
        cipher.final(),
      ]);
      const packed = Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]);
      return `${envelopeVersion}.${packed.toString("base64url")}`;
    },

    open(envelope: string): AdminSmtpSettings {
      try {
        const [version, encoded, ...extra] = envelope.split(".");
        if (version !== envelopeVersion || !encoded || extra.length)
          throw new Error("Invalid envelope format.");
        const packed = Buffer.from(encoded, "base64url");
        const ciphertextOffset = nonceLength + tagLength;
        if (
          packed.length <= ciphertextOffset ||
          packed.toString("base64url") !== encoded
        )
          throw new Error("Invalid envelope encoding.");
        const decipher = createDecipheriv(
          "aes-256-gcm",
          key,
          packed.subarray(0, nonceLength),
        );
        decipher.setAAD(settingsPurpose);
        decipher.setAuthTag(packed.subarray(nonceLength, ciphertextOffset));
        const plaintext = Buffer.concat([
          decipher.update(packed.subarray(ciphertextOffset)),
          decipher.final(),
        ]).toString("utf8");
        const settings: unknown = JSON.parse(plaintext);
        return adminSmtpSettingsSchema.parse(settings);
      } catch {
        throw new Error("Unable to open encrypted SMTP configuration.");
      }
    },
  };
}
