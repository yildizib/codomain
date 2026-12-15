const codeLifetimeMs = 5 * 60_000;
const resendIntervalMs = 60_000;
const resendLimit = 3;
const failureLimit = 5;

export interface LoginOtp {
  codeExpiresAt: number;
  resendAt: number;
  resends: number;
  failures: number;
}

export function beginLoginOtp(now: number): LoginOtp {
  return {
    codeExpiresAt: now + codeLifetimeMs,
    resendAt: now + resendIntervalMs,
    resends: 0,
    failures: 0,
  };
}

export function resendLoginOtp(challenge: LoginOtp, now: number) {
  if (
    challenge.failures >= failureLimit ||
    challenge.resends >= resendLimit ||
    now >= challenge.codeExpiresAt
  ) {
    return { status: "unavailable" } as const;
  }
  if (now < challenge.resendAt) {
    return {
      status: "cooldown",
      retryAfter: Math.ceil((challenge.resendAt - now) / 1000),
    } as const;
  }
  return {
    status: "resend",
    challenge: {
      ...challenge,
      codeExpiresAt: now + codeLifetimeMs,
      resendAt: now + resendIntervalMs,
      resends: challenge.resends + 1,
    },
  } as const;
}

export function verifyLoginOtp(
  challenge: LoginOtp,
  matches: boolean,
  now: number,
) {
  if (challenge.failures >= failureLimit) return { status: "ended" } as const;
  if (now >= challenge.codeExpiresAt) return { status: "expired" } as const;
  if (matches) return { status: "verified" } as const;
  const failures = challenge.failures + 1;
  return failures === failureLimit
    ? ({ status: "ended" } as const)
    : ({ status: "rejected", challenge: { ...challenge, failures } } as const);
}
