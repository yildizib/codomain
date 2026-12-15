import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { LoginOtpSecurity } from "../application/login-challenges.js";

export function loginOtpSecurity(key: Buffer): LoginOtpSecurity {
  if (key.length !== 32) throw new Error("Login OTP requires a 256-bit key.");
  return {
    newId: randomUUID,
    newCode: () => String(randomInt(1_000_000)).padStart(6, "0"),
    digest: (id, code) =>
      createHmac("sha256", key)
        .update(`login-otp\0${id}\0${code}`)
        .digest("hex"),
    matches: (expected, actual) =>
      timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual, "hex")),
  };
}
