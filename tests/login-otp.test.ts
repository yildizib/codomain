import { expect, it } from "vitest";
import {
  beginLoginOtp,
  resendLoginOtp,
  verifyLoginOtp,
} from "../modules/identity/src/domain/login-otp";

it("accepts a correct code only before its five-minute deadline", () => {
  const otp = beginLoginOtp(1000);
  expect(verifyLoginOtp(otp, true, 300_999)).toEqual({ status: "verified" });
  expect(verifyLoginOtp(otp, true, 301_000)).toEqual({ status: "expired" });
});

it("preserves failures across replacements and ends the attempt after the fifth error", () => {
  const first = beginLoginOtp(0);
  const wrong = verifyLoginOtp(first, false, 0);
  expect(wrong.status).toBe("rejected");
  if (wrong.status !== "rejected")
    throw new Error("Expected a failed OTP attempt.");
  expect(resendLoginOtp(wrong.challenge, 59_999)).toEqual({
    status: "cooldown",
    retryAfter: 1,
  });
  const replacement = resendLoginOtp(wrong.challenge, 60_000);
  if (replacement.status !== "resend")
    throw new Error("Expected OTP replacement.");
  expect(replacement.challenge.failures).toBe(1);
  expect(replacement.challenge.codeExpiresAt).toBe(360_000);
  const final = { ...replacement.challenge, failures: 4 };
  expect(verifyLoginOtp(final, false, 60_000)).toEqual({ status: "ended" });
  expect(verifyLoginOtp({ ...final, failures: 5 }, true, 60_000)).toEqual({
    status: "ended",
  });
  expect(resendLoginOtp({ ...final, failures: 5 }, 120_000)).toEqual({
    status: "unavailable",
  });
});

it("allows exactly three resends in one attempt", () => {
  let challenge = beginLoginOtp(0);
  for (const now of [60_000, 120_000, 180_000]) {
    const result = resendLoginOtp(challenge, now);
    if (result.status !== "resend") throw new Error("Expected OTP resend.");
    challenge = result.challenge;
  }
  expect(resendLoginOtp(challenge, 240_000)).toEqual({ status: "unavailable" });
});
