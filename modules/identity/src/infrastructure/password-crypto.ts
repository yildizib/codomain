import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import type { PasswordIdentitySecurity } from "../application/password-identity.js";

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}

function digest(token: string): string {
  return createHash("sha256").update(token, "ascii").digest("hex");
}

export const passwordIdentitySecurity: PasswordIdentitySecurity = {
  newAccountId: randomUUID,
  async hashPassword(password) {
    const salt = randomBytes(16);
    const key = await derive(password, salt);
    return `scrypt-v1$${salt.toString("base64url")}$${key.toString("base64url")}`;
  },
  newLinkToken() {
    const secret = randomBytes(32).toString("base64url");
    return { secret, digest: digest(secret) };
  },
  digestLinkToken(secret) {
    return /^[A-Za-z0-9_-]{43}$/.test(secret) ? digest(secret) : undefined;
  },
};

export async function verifyPassword(
  password: string,
  stored: string | null | undefined,
): Promise<boolean> {
  const match = /^scrypt-v1\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/.exec(
    stored ?? "",
  );
  const salt = match?.[1]
    ? Buffer.from(match[1], "base64url")
    : Buffer.alloc(16);
  const expected = match?.[2]
    ? Buffer.from(match[2], "base64url")
    : Buffer.alloc(32);
  const computed = await derive(password, salt);
  return timingSafeEqual(computed, expected) && match !== null;
}

export function createAccountLinkCipher(key: Buffer) {
  return createMailSecretCipher(key, 43, "account link");
}

export function createLoginOtpCipher(key: Buffer) {
  return createMailSecretCipher(key, 6, "login code");
}

function createMailSecretCipher(key: Buffer, length: number, purpose: string) {
  if (key.length !== 32)
    throw new Error(`Encryption for ${purpose} requires a 256-bit key.`);
  return {
    seal(secret: string, linkDigest: string): string {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(Buffer.from(linkDigest, "ascii"));
      const sealed = Buffer.concat([
        cipher.update(secret, "ascii"),
        cipher.final(),
      ]);
      return Buffer.concat([nonce, cipher.getAuthTag(), sealed]).toString(
        "base64url",
      );
    },
    open(sealed: string, linkDigest: string): string {
      const packed = Buffer.from(sealed, "base64url");
      if (packed.length !== 28 + length)
        throw new Error(`Invalid encrypted ${purpose}.`);
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        packed.subarray(0, 12),
      );
      decipher.setAAD(Buffer.from(linkDigest, "ascii"));
      decipher.setAuthTag(packed.subarray(12, 28));
      return Buffer.concat([
        decipher.update(packed.subarray(28)),
        decipher.final(),
      ]).toString("ascii");
    },
  };
}
