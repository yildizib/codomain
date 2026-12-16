import { expect, it, vi } from "vitest";
import { deliverLoginCode } from "../apps/worker/src/login-code-mail";
import { deliverSignInAlert } from "../apps/worker/src/sign-in-alert-mail";
import type { LoginChallenge } from "../modules/identity/src/application/login-challenges";
import {
  googleCredential,
  loginChallenge,
  loginCodeDelivery,
  passwordAccount,
  signInActivity,
  signInAlert,
} from "../modules/identity/src/infrastructure/account-schema";
import { GoogleCredentials1765756802000 } from "../modules/identity/src/infrastructure/migrations/1765756802000-google-credentials";
import { LoginChallenges1765756803000 } from "../modules/identity/src/infrastructure/migrations/1765756803000-login-challenges";
import { SignInActivity1765756804000 } from "../modules/identity/src/infrastructure/migrations/1765756804000-sign-in-activity";
import { PostgresLoginChallenges } from "../modules/identity/src/infrastructure/postgres-login-challenges";
import { loginOtpSecurity } from "../modules/identity/src/infrastructure/login-otp-security";
import { PostgresPasswordAccounts } from "../modules/identity/src/infrastructure/postgres-password-accounts";
import { PostgresSignInActivity } from "../modules/identity/src/infrastructure/postgres-sign-in-activity";

const now = new Date("2026-12-15T13:00:00Z");
const expiry = new Date(now.getTime() + 300_000);
const identity = { subject: "google-user", email: "owner@example.test" };
const account = {
  id: "owner",
  email: identity.email,
  language: "tr",
  verifiedAt: now,
  sessionVersion: 3,
  deletionDueAt: null,
};
const details = {
  accountId: account.id,
  credentialVersion: 3,
  method: "password",
  remember: false,
  ip: "192.0.2.2",
  browser: "Fixture",
  device: "Desktop",
  deviceKey: "d".repeat(64),
} as const;
const active = {
  details,
  codeDigest: "protected-digest",
  otp: {
    codeExpiresAt: expiry.getTime(),
    resendAt: now.getTime(),
    failures: 0,
    resends: 0,
  },
} satisfies LoginChallenge;

function repository() {
  return {
    insert: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    delete: vi.fn().mockResolvedValue(undefined),
    find: vi.fn().mockResolvedValue([]),
    findBy: vi.fn().mockResolvedValue([]),
    findOneBy: vi.fn().mockResolvedValue(null),
    findOne: vi.fn().mockResolvedValue(null),
    existsBy: vi.fn().mockResolvedValue(false),
  };
}

function fixture() {
  const owner = repository(),
    google = repository(),
    challenges = repository(),
    codes = repository(),
    activities = repository(),
    alerts = repository();
  owner.findOne.mockResolvedValue(account);
  owner.findOneBy.mockResolvedValue(account);
  const repositories = new Map<object, ReturnType<typeof repository>>([
    [passwordAccount, owner],
    [googleCredential, google],
    [loginChallenge, challenges],
    [loginCodeDelivery, codes],
    [signInActivity, activities],
    [signInAlert, alerts],
  ]);
  const manager = {
    getRepository(entity: object) {
      const value = repositories.get(entity);
      if (!value) throw new Error("Unexpected customer repository.");
      return value;
    },
  };
  const db = {
    ...manager,
    manager,
    transaction: vi.fn((fn: (tx: typeof manager) => Promise<unknown>) =>
      fn(manager),
    ),
  } as unknown as ConstructorParameters<typeof PostgresPasswordAccounts>[0];
  const intent = vi.fn().mockResolvedValue(undefined);
  const encryption = {
    seal: vi.fn().mockReturnValue("sealed-code"),
    open: vi.fn().mockReturnValue("123456"),
  };
  const jobs = {
    claim: vi.fn().mockResolvedValue(true),
    finish: vi.fn().mockResolvedValue(true),
  };
  return {
    db,
    manager,
    intent,
    encryption,
    jobs,
    owner,
    google,
    challenges,
    codes,
    activities,
    alerts,
  };
}

it("reserves Google identities transactionally and compares existing owner email and credential version under lock", async () => {
  const f = fixture();
  const accounts = new PostgresPasswordAccounts(
    f.db,
    f.encryption.seal,
    f.intent,
  );
  expect(await accounts.findByGoogleSubject(identity.subject)).toBeNull();
  const created = await accounts.createGoogleAccount(
    identity,
    { language: "tr", policies: { terms: "terms-1", privacy: "privacy-1" } },
    now,
  );
  expect(created).toMatchObject({
    passwordHash: null,
    verifiedAt: now,
    loginOtpEnabled: false,
  });
  expect(f.google.insert).toHaveBeenCalledWith({
    accountId: created?.id,
    subject: identity.subject,
  });
  f.google.findOneBy.mockResolvedValueOnce({ accountId: account.id });
  expect(await accounts.findByGoogleSubject(identity.subject)).toEqual(account);
  expect(
    await accounts.linkGoogleAccount(
      { ...identity, email: "another@example.test" },
      account.id,
      3,
    ),
  ).toBe(false);
  expect(await accounts.linkGoogleAccount(identity, account.id, 2)).toBe(false);
  expect(await accounts.linkGoogleAccount(identity, account.id, 3)).toBe(true);
  expect(f.owner.findOne).toHaveBeenCalledWith({
    where: { id: account.id },
    lock: { mode: "pessimistic_write" },
  });
  f.google.findOneBy.mockResolvedValueOnce({ subject: "different" });
  expect(await accounts.linkGoogleAccount(identity, account.id, 3)).toBe(false);
  expect(await accounts.configureLoginOtp(account.id, 3, true)).toBe(true);
  expect(f.owner.update).toHaveBeenCalledWith(
    {
      id: account.id,
      sessionVersion: 3,
      deletionDueAt: expect.objectContaining({ type: "isNull" }),
    },
    { sessionVersion: 4, loginOtpEnabled: true },
  );
});

it("writes protected OTP intents, rejects replaced and expired codes and sends only currently eligible mail", async () => {
  const f = fixture();
  const store = new PostgresLoginChallenges(f.db, f.encryption, f.intent);
  await store.start("challenge", active, "123456");
  expect(f.challenges.insert).toHaveBeenCalledWith({
    id: "challenge",
    accountId: account.id,
    state: active,
    expiresAt: expiry,
  });
  const stored = f.codes.insert.mock.calls[0]?.[0] as {
    id: string;
    codeDigest: string;
    sealedCode: string;
  };
  expect(stored).toMatchObject({
    codeDigest: active.codeDigest,
    sealedCode: "sealed-code",
  });
  expect(JSON.stringify(stored)).not.toContain("123456");
  expect(f.intent).toHaveBeenCalledWith(f.manager, stored.id, expect.any(Date));
  expect(
    await store.change("missing", () => ({
      action: "keep",
      result: "present",
    })),
  ).toBeUndefined();
  f.challenges.findOne.mockResolvedValue({ state: active });
  await store.change("challenge", (state) => ({
    result: "changed",
    action: "replace",
    next: { ...state, codeDigest: "replacement" },
    code: "789012",
  }));
  expect(f.challenges.update).toHaveBeenCalledTimes(1);
  expect(f.codes.insert).toHaveBeenCalledTimes(2);
  f.codes.findOneBy.mockResolvedValue(stored);
  f.challenges.findOneBy.mockResolvedValue({
    expiresAt: expiry,
    state: { ...active, codeDigest: "replacement" },
  });
  expect(await store.pendingCode(stored.id, now)).toBeUndefined();
  f.challenges.findOneBy.mockResolvedValue({
    expiresAt: expiry,
    state: active,
  });
  expect(await store.pendingCode(stored.id, expiry)).toBeUndefined();
  const send = vi.fn().mockResolvedValue(undefined);
  expect(
    await deliverLoginCode(stored.id, f.jobs, store, send, () => now),
  ).toBe("succeeded");
  expect(send).toHaveBeenCalledWith(
    {
      to: identity.email,
      subject: "Codomain giriş kodu",
      text: expect.stringContaining("\n\n123456"),
    },
    {
      accountId: account.id,
      language: "tr",
      template: "customer-sign-in-code",
    },
  );
  expect(f.codes.delete).toHaveBeenCalledWith({ id: stored.id });
  f.owner.findOneBy.mockResolvedValueOnce(null);
  expect(
    await store.change("challenge", () => ({
      action: "keep",
      result: "present",
    })),
  ).toBeUndefined();
  await store.change("challenge", () => ({ action: "delete", result: "used" }));
  await store.discardExpired(expiry);
  expect(f.challenges.delete).toHaveBeenCalledTimes(3);
});

it("binds action OTPs to the session, purpose and current credential version independently of login OTP", async () => {
  const f = fixture();
  const store = new PostgresLoginChallenges(f.db, f.encryption, f.intent);
  const security = {
    ...loginOtpSecurity(Buffer.alloc(32, 7)),
    newCode: () => "123456",
  };
  const proof = {
    purpose: "schedule-deletion",
    sessionDigest: "e".repeat(64),
  } as const;
  f.owner.findOne.mockResolvedValue({ ...account, loginOtpEnabled: false });
  f.owner.findOneBy.mockResolvedValue({ ...account, loginOtpEnabled: false });
  const begin = () =>
    store.beginOwnerAction(details, proof, security, () => now);
  const issued = await begin();
  expect(issued.status).toBe("sent");
  if (issued.status !== "sent")
    throw new Error("Fixture challenge was not issued.");
  const state = f.challenges.insert.mock.calls[0]?.[0];
  const delivery = f.codes.insert.mock.calls[0]?.[0];
  f.challenges.findOneBy.mockResolvedValue(state);
  f.challenges.findOne.mockResolvedValue(state);
  f.codes.findOneBy.mockResolvedValue(delivery);
  expect(await begin()).toEqual({ status: "cooldown", retryAt: expiry });
  expect(
    await store.change(issued.id, () => {
      throw new Error("Login code substitution.");
    }),
  ).toBeUndefined();
  const send = vi.fn();
  await deliverLoginCode(delivery.id, f.jobs, store, send, () => now);
  expect(send).toHaveBeenCalledWith(
    {
      to: identity.email,
      subject: "Codomain gizlilik işlemi kodu",
      text: expect.stringContaining("\n\n123456"),
    },
    { accountId: account.id, language: "tr", template: "owner-privacy-code" },
  );
  const input = {
    ...proof,
    id: issued.id,
    accountId: details.accountId,
    credentialVersion: details.credentialVersion,
    code: "123456",
  };
  const apply = vi.fn().mockResolvedValue("scheduled");
  expect(
    await store.confirmOwnerAction(
      { ...input, sessionDigest: "a".repeat(64) },
      security,
      apply,
      () => now,
    ),
  ).toEqual({ status: "unavailable" });
  expect(
    await store.confirmOwnerAction(
      { ...input, credentialVersion: 5 },
      security,
      apply,
      () => now,
    ),
  ).toEqual({ status: "unavailable" });
  expect(
    await store.confirmOwnerAction(input, security, apply, () => expiry),
  ).toEqual({ status: "unavailable" });
  expect(
    await store.confirmOwnerAction(
      { ...input, code: "000000" },
      security,
      apply,
      () => now,
    ),
  ).toEqual({ status: "rejected" });
  expect(apply).not.toHaveBeenCalled();
  expect(
    await store.confirmOwnerAction(input, security, apply, () => now),
  ).toEqual({ status: "verified", result: "scheduled" });
  expect(apply).toHaveBeenCalledExactlyOnceWith(f.manager, now);
  const consumed = f.challenges.update.mock.lastCall?.[1]?.state;
  f.challenges.findOne.mockResolvedValue({ ...state, state: consumed });
  f.challenges.findOneBy.mockResolvedValue({ ...state, state: consumed });
  expect(
    await store.confirmOwnerAction(input, security, apply, () => now),
  ).toEqual({ status: "unavailable" });
  expect(await store.pendingCode(delivery.id, now)).toBeUndefined();
});

it("records owner-scoped sign-in activity, deduplicates security alerts and renders localized mail without credentials", async () => {
  const f = fixture();
  const store = new PostgresSignInActivity(f.db, f.intent, () => now);
  expect(await store.record({ ...details, outcome: "success" })).toBe(true);
  expect(f.alerts.insert).toHaveBeenLastCalledWith(
    expect.objectContaining({ kind: "new-device", accountId: account.id }),
  );
  f.activities.existsBy.mockResolvedValueOnce(true);
  expect(await store.record({ ...details, outcome: "success" })).toBe(false);
  expect(
    await store.record({
      ...details,
      outcome: "incorrect-password",
      accountFailures: 5,
    }),
  ).toBe(true);
  f.alerts.existsBy.mockResolvedValueOnce(true);
  expect(
    await store.record({
      ...details,
      outcome: "incorrect-password",
      accountFailures: 5,
    }),
  ).toBe(false);
  expect(
    await store.record({
      ...details,
      accountId: null,
      outcome: "incorrect-password",
    }),
  ).toBe(false);
  const alert = f.alerts.insert.mock.calls[0]?.[0] as {
    id: string;
    activityId: string;
  };
  const activity = f.activities.insert.mock.calls[0]?.[0] as object;
  f.activities.find.mockResolvedValue([activity]);
  f.activities.findBy.mockResolvedValue([activity]);
  f.alerts.find.mockResolvedValue([alert]);
  const list = await store.list(account.id);
  expect(list.activity[0]).not.toHaveProperty("deviceKey");
  expect(f.activities.find).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ accountId: account.id }),
    }),
  );
  f.alerts.findOneBy.mockResolvedValue(alert);
  f.activities.findOneBy.mockResolvedValue(activity);
  const send = vi.fn().mockResolvedValue(undefined);
  expect(
    await deliverSignInAlert(
      alert.id,
      f.jobs,
      store,
      send,
      "https://panel.example.test",
    ),
  ).toBe("succeeded");
  expect(send).toHaveBeenCalledWith(
    {
      to: account.email,
      subject: "Codomain hesabınıza yeni bir cihaz giriş yaptı",
      text: expect.stringContaining("https://panel.example.test/account"),
    },
    {
      accountId: account.id,
      language: "tr",
      template: "customer-sign-in-alert",
    },
  );
  await store.prune(now);
  expect(f.activities.delete).toHaveBeenCalledOnce();
});

it("protects active OTP settings, Google credentials and sign-in history on migration rollback", async () => {
  const migrations = [
    new GoogleCredentials1765756802000(),
    new LoginChallenges1765756803000(),
    new SignInActivity1765756804000(),
  ];
  const count = vi.fn().mockResolvedValue(1);
  const countBy = vi.fn().mockResolvedValue(1);
  const column = { clone: () => ({ isNullable: false }) };
  const runner = {
    getTable: vi.fn().mockResolvedValue({ findColumnByName: () => column }),
    changeColumn: vi.fn().mockResolvedValue(undefined),
    createTable: vi.fn().mockResolvedValue(undefined),
    addColumn: vi.fn().mockResolvedValue(undefined),
    dropColumn: vi.fn().mockResolvedValue(undefined),
    dropTable: vi.fn().mockResolvedValue(undefined),
    manager: { getRepository: () => ({ count, countBy }) },
  } as unknown as Parameters<(typeof migrations)[number]["up"]>[0];
  for (const migration of migrations) {
    await migration.up(runner);
    await expect(migration.down(runner)).rejects.toThrow("Refusing");
  }
  expect(runner.dropTable).not.toHaveBeenCalled();
  count.mockResolvedValue(0);
  countBy.mockResolvedValue(0);
  for (const migration of migrations) await migration.down(runner);
  expect(runner.dropTable).toHaveBeenCalledTimes(5);
});
