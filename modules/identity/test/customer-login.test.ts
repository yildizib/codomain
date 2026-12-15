import { expect, it, vi } from "vitest";
import { CustomerLogin } from "../src/application/customer-login";
import { GoogleAccounts } from "../src/application/google-accounts";
import { GoogleSignIn } from "../src/application/google-sign-in";
import {
  LoginChallenges,
  type LoginChallenge,
  type LoginChallengeStore,
  type LoginDetails,
} from "../src/application/login-challenges";
import { loginOtpSecurity } from "../src/infrastructure/login-otp-security";
import {
  createAccountLinkCipher,
  createLoginOtpCipher,
} from "../src/infrastructure/password-crypto";
import { RedisGoogleRedirects } from "../src/infrastructure/redis-google-redirects";
import { RedisLoginAdmissions } from "../src/infrastructure/redis-login-admissions";

const accountId = "b91d7739-3188-4650-8916-824805ea8706";
const account = {
  id: accountId,
  passwordHash: null,
  verifiedAt: new Date(),
  sessionVersion: 1,
  loginOtpEnabled: true,
};
const googleIdentity = {
  subject: "google-customer",
  email: "customer@example.test",
};
const terms = { terms: "terms-1", privacy: "privacy-1" };
const metadata = {
  method: "google",
  device: "Desktop",
  deviceKey: "a".repeat(64),
  browser: "Fixture",
  ip: "192.0.2.7",
  remember: true,
} as const;
const details: LoginDetails = { ...metadata, accountId, credentialVersion: 1 };

it("round-trips six-digit mail codes across API and Worker while keeping legacy link envelopes strict", () => {
  const key = Buffer.alloc(32, 9);
  const cipher = createLoginOtpCipher(key);
  const digest = loginOtpSecurity(key).digest(accountId, "007123");
  const sealed = cipher.seal("007123", digest);
  expect(createLoginOtpCipher(key).open(sealed, digest)).toBe("007123");
  expect(() => cipher.open(sealed, "wrong-purpose")).toThrow();
  expect(() => createAccountLinkCipher(key).open(sealed, digest)).toThrow(
    "Invalid encrypted account link",
  );
});

function memoryRedis() {
  const entries = new Map<string, string>();
  return {
    entries,
    set: vi.fn((key: string, value: string) => {
      if (entries.has(key)) return null;
      entries.set(key, value);
      return "OK";
    }),
    get: vi.fn((key: string) => entries.get(key) ?? null),
    getdel: vi.fn((key: string) => {
      const value = entries.get(key);
      entries.delete(key);
      return value ?? null;
    }),
  };
}

it("binds Google callbacks to their browser and requires independent proof before linking", async () => {
  const redis = memoryRedis();
  const redirect = new RedisGoogleRedirects(
    redis as unknown as ConstructorParameters<typeof RedisGoogleRedirects>[0],
  );
  const store = {
    findByGoogleSubject: vi.fn().mockResolvedValue(null),
    createGoogleAccount: vi.fn().mockResolvedValue(null),
    linkGoogleAccount: vi.fn().mockResolvedValue(true),
  };
  const accounts = new GoogleAccounts(store, terms, () => new Date(1000));
  const state = "s".repeat(43),
    browser = "b".repeat(43);
  const provider = {
    start: () => ({
      url: "https://accounts.google.com",
      state,
      verifier: "v".repeat(43),
      nonce: "n".repeat(43),
    }),
    exchange: vi.fn().mockResolvedValue(googleIdentity),
  };
  const google = new GoogleSignIn(provider, redirect, accounts, () => browser);
  await google.begin({ kind: "login", remember: true });
  expect([...redis.entries.keys()][0]).not.toContain(state);
  await expect(google.finish(state, "short", "code")).resolves.toEqual({
    status: "invalid-redirect",
  });
  await expect(google.finish(state, "c".repeat(43), "code")).resolves.toEqual({
    status: "invalid-redirect",
  });
  expect(provider.exchange).not.toHaveBeenCalled();
  await expect(google.finish(state, browser, "code")).resolves.toEqual({
    status: "ownership-or-registration-required",
    remember: true,
  });
  await expect(google.finish(state, browser, "code")).resolves.toEqual({
    status: "invalid-redirect",
  });
  expect(store.createGoogleAccount).not.toHaveBeenCalled();
  expect(store.linkGoogleAccount).not.toHaveBeenCalled();

  await google.begin({
    kind: "link",
    ownerId: accountId,
    credentialVersion: 1,
  });
  await expect(
    google.finish(state, browser, "code", { ...account, sessionVersion: 2 }),
  ).resolves.toEqual({ status: "invalid-redirect" });
  await google.begin({
    kind: "link",
    ownerId: accountId,
    credentialVersion: 1,
  });
  await expect(google.finish(state, browser, "code", account)).resolves.toEqual(
    { status: "linked" },
  );
  expect(store.linkGoogleAccount).toHaveBeenCalledWith(
    googleIdentity,
    accountId,
    1,
  );
  expect(
    await accounts.link(googleIdentity, { ...account, verifiedAt: null }),
  ).toBe(false);

  await google.begin({
    kind: "register",
    remember: false,
    registration: { language: "tr", policies: terms },
  });
  store.createGoogleAccount.mockResolvedValueOnce(account);
  expect(await google.finish(state, browser, "code")).toEqual({
    status: "created",
    account,
    remember: false,
  });
  store.findByGoogleSubject.mockResolvedValueOnce(account);
  expect(await accounts.resolve(googleIdentity)).toEqual({
    status: "existing",
    account,
  });
});

function challenges() {
  let current: LoginChallenge | undefined;
  let clock = 1000;
  const send = vi.fn();
  const store: LoginChallengeStore = {
    async start(_id, challenge, code) {
      current = challenge;
      send(code);
    },
    async change(_id, decide) {
      if (!current) return undefined;
      const result = decide(current);
      if (result.action === "delete") current = undefined;
      if (result.action === "replace") {
        current = result.next;
        if (result.code) send(result.code);
      }
      return result.result;
    },
  };
  const security = loginOtpSecurity(Buffer.alloc(32, 9));
  const newCode = vi
    .fn()
    .mockReturnValueOnce("123456")
    .mockReturnValueOnce("123456")
    .mockReturnValue("789012");
  return {
    otp: new LoginChallenges(store, { ...security, newCode }, () => clock),
    send,
    move: (amount: number) => {
      clock += amount;
    },
    digest: () => current?.codeDigest,
  };
}

it("binds OTP to its challenge, invalidates the original code on resend and records failed guesses", async () => {
  const { otp, send, move, digest } = challenges();
  expect(() => loginOtpSecurity(Buffer.alloc(1))).toThrow();
  const challenge = await otp.begin(details);
  const old = digest();
  expect(send).toHaveBeenLastCalledWith("123456");
  expect(old).not.toContain("123456");
  expect(await otp.resend(challenge.id)).toEqual({
    status: "cooldown",
    retryAfter: 60,
  });
  move(60_000);
  expect(await otp.resend(challenge.id)).toMatchObject({ status: "resend" });
  expect(send).toHaveBeenLastCalledWith("789012");
  expect(digest()).not.toBe(old);
  expect(await otp.verify(challenge.id, "123456")).toEqual({
    status: "rejected",
    details,
  });
  expect(await otp.verify(challenge.id, "789012")).toEqual({
    status: "verified",
    details,
  });
  expect(await otp.verify(challenge.id, "789012")).toBeUndefined();
});

it("does not grant a session before OTP, and consumes cap continuation only once", async () => {
  const { otp } = challenges();
  const redis = memoryRedis();
  const admissions = new RedisLoginAdmissions(
    redis as unknown as ConstructorParameters<typeof RedisLoginAdmissions>[0],
  );
  const store = {
    findById: vi.fn().mockResolvedValue(account),
    findByEmail: vi.fn(),
  };
  const admit = vi
    .fn()
    .mockResolvedValueOnce({ status: "session-limit", sessions: [] })
    .mockResolvedValue({
      status: "issued",
      token: "session",
      csrfToken: "proof",
      lifetime: 2592000,
    });
  const rejected = vi.fn().mockResolvedValue(undefined);
  const login = new CustomerLogin(store, otp, admissions, admit, rejected);
  const pending = await login.begin(account, metadata);
  expect(pending.status).toBe("otp-required");
  if (pending.status !== "otp-required")
    throw new Error("Required code was bypassed.");
  expect(admit).not.toHaveBeenCalled();
  expect(await login.submitCode(pending.id, "000000")).toEqual({
    status: "invalid-code",
  });
  expect(rejected).toHaveBeenCalledExactlyOnceWith(details);
  const capped = await login.submitCode(pending.id, "123456");
  if (capped.status !== "session-limit")
    throw new Error("Expected session-limit continuation.");
  expect(await login.pending(capped.grant)).toEqual(account);
  expect(await login.replace(capped.grant, "session-to-end")).toMatchObject({
    status: "issued",
    verified: true,
    lifetime: 2592000,
  });
  expect(admit).toHaveBeenLastCalledWith(details, "session-to-end");
  expect(await login.replace(capped.grant, "session-to-end")).toEqual({
    status: "invalid-admission",
  });
  store.findById.mockResolvedValue({ ...account, sessionVersion: 2 });
  expect(
    await login.begin({ ...account, loginOtpEnabled: false }, metadata),
  ).toEqual({ status: "invalid-admission" });
});
