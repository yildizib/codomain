import { expect, it, vi } from "vitest";
import {
  AdminAccess,
  type AdminAccessStore,
  type AdminLoginChallenge,
} from "../src/application/admin-access.js";
import {
  AdminSetup,
  type AdminSetupStore,
  type AdminSetupDraft,
} from "../src/application/admin-setup.js";

const admin = {
  id: "a8d23f13-0b32-4c58-89e7-aecc410bc728",
  email: "operator@example.test",
  language: "tr",
  passwordHash: "hashed",
  sessionVersion: 0,
} as const;
const credentials = {
  email: admin.email,
  password: "Fixture123",
  ip: "192.0.2.1",
};

function security() {
  let sequence = 0;
  return {
    async hashPassword() {
      return admin.passwordHash;
    },
    newLinkToken() {
      const secret = `token-${++sequence}`;
      return { secret, digest: `digest:${secret}` };
    },
    digestLinkToken: (secret: string) =>
      secret.startsWith("token-") ? `digest:${secret}` : undefined,
  };
}

const otp = {
  newId: () => admin.id,
  newCode: () => "123456",
  digest: (id: string, code: string) => `${id}:${code}`,
  matches: (expected: string, actual: string) => expected === actual,
};

it("requires a valid email challenge for normal access but can consume a recovery code without SMTP", async () => {
  let pending: AdminLoginChallenge | undefined;
  const store = {
    findAdmin: vi.fn().mockResolvedValue(admin),
    async createChallenge(challenge: AdminLoginChallenge) {
      pending = challenge;
    },
    async verifyChallenge(
      digest: string,
      matches: (challenge: AdminLoginChallenge) => boolean,
    ) {
      if (!pending || pending.digest !== digest || !matches(pending)) return;
      pending = undefined;
      return { adminId: admin.id, version: 0, newlyVerified: true };
    },
    resendChallenge: vi
      .fn<AdminAccessStore["resendChallenge"]>()
      .mockResolvedValueOnce({ status: "rate-limited", retryAfter: 59 })
      .mockResolvedValueOnce({ status: "ready", admin })
      .mockResolvedValue({ status: "ready", admin }),
    useRecoveryCode: vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false),
    isActive: vi.fn().mockResolvedValue(true),
  } satisfies AdminAccessStore;
  const sessions = {
    issue: vi.fn().mockResolvedValue("administrator-session"),
    read: vi
      .fn()
      .mockResolvedValueOnce({ adminId: admin.id, version: 0 })
      .mockResolvedValue(undefined),
    revoke: vi.fn(),
  };
  const attempts = {
    retryAfter: vi.fn().mockResolvedValueOnce(60).mockResolvedValue(0),
    failed: vi
      .fn()
      .mockResolvedValueOnce({ retryAfter: 0 })
      .mockResolvedValue({ retryAfter: 300 }),
    succeeded: vi.fn(),
  };
  const verifyPassword = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true);
  const deliver = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true);
  const access = new AdminAccess(
    store,
    sessions,
    attempts,
    security(),
    otp,
    verifyPassword,
    deliver,
  );
  expect(await access.password(credentials)).toEqual({
    status: "rate-limited",
    retryAfter: 60,
  });
  expect(await access.password(credentials)).toEqual({ status: "denied" });
  expect(await access.password(credentials)).toEqual({
    status: "rate-limited",
    retryAfter: 300,
  });
  expect(await access.password(credentials)).toEqual({
    status: "mail-unavailable",
  });
  const begin = await access.password(credentials);
  expect(begin).toEqual({ status: "otp-required", token: "token-2" });
  expect(sessions.issue).not.toHaveBeenCalled();
  expect(await access.resend("bad")).toEqual({ status: "denied" });
  expect(await access.resend("token-2")).toEqual({
    status: "rate-limited",
    retryAfter: 59,
  });
  expect(await access.resend("token-2")).toEqual({
    status: "mail-unavailable",
  });
  expect(await access.resend("token-2")).toEqual({ status: "otp-required" });
  expect(await access.code("token-2", "000000")).toBeUndefined();
  expect(await access.code("not-a-token", "123456")).toBeUndefined();
  const verified = await access.code("token-2", "123456");
  expect(verified?.token).toBe("administrator-session");
  expect(verified?.recoveryCodes).toHaveLength(10);
  expect(await access.code("token-2", "123456")).toBeUndefined();
  expect(
    await access.password({ ...credentials, recoveryCode: "bad" }),
  ).toEqual({ status: "denied" });
  expect(
    await access.password({ ...credentials, recoveryCode: "token-recovery" }),
  ).toEqual({ status: "signed-in", token: "administrator-session" });
  expect(
    await access.password({ ...credentials, recoveryCode: "token-recovery" }),
  ).toEqual({ status: "denied" });
  expect(deliver).toHaveBeenCalledTimes(4);
  expect(await access.active("administrator-session")).toBe(true);
  await access.logout("administrator-session");
  expect(sessions.revoke).toHaveBeenCalledWith("administrator-session");
  expect(await access.active("administrator-session")).toBe(false);
});

it("stages only tested SMTP and verifies the setup code before emitting recovery secrets", async () => {
  let draft: AdminSetupDraft | undefined;
  let now = 0;
  const store = {
    canPrepare: vi.fn().mockResolvedValue(true),
    stage: vi
      .fn<AdminSetupStore["stage"]>()
      .mockResolvedValueOnce(false)
      .mockImplementation(async (_, next) => {
        draft = next;
        return true;
      }),
    finish: vi
      .fn<AdminSetupStore["finish"]>()
      .mockImplementation(async (_, clock, decide) => {
        if (!draft) return false;
        const result = decide(draft, clock());
        if (result.status === "verified") {
          expect(result.recoveryDigests).toHaveLength(10);
          expect(
            result.recoveryDigests.every((digest) =>
              digest.startsWith("digest:"),
            ),
          ).toBe(true);
          draft = undefined;
        } else if (result.status === "rejected") draft.otp = result.otp;
        return result.status === "verified";
      }),
  } satisfies AdminSetupStore;
  const mail = {
    test: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    deliverCode: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    seal: vi.fn().mockReturnValue("encrypted-settings"),
  };
  const setup = new AdminSetup(store, security(), otp, mail, () => now);
  const input = { ...credentials, language: "tr", smtp: "settings" } as const;
  expect(await setup.prepare("token-grant", { ...input, email: "bad" })).toBe(
    "invalid-input",
  );
  expect(await setup.prepare("bad", input)).toBe("setup-unavailable");
  expect(await setup.prepare("token-grant", input)).toBe("smtp-test-failed");
  expect(await setup.prepare("token-grant", input)).toBe("setup-unavailable");
  expect(await setup.prepare("token-grant", input)).toBe(
    "code-delivery-failed",
  );
  expect(await setup.prepare("token-grant", input)).toBe("code-sent");
  expect(draft).toMatchObject({
    passwordHash: admin.passwordHash,
    smtpEnvelope: "encrypted-settings",
  });
  expect(await setup.finish("token-grant", "abc")).toBeUndefined();
  expect(await setup.finish("token-grant", "000000")).toBeUndefined();
  expect(draft?.otp.failures).toBe(1);
  const codes = await setup.finish("token-grant", "123456");
  expect(codes).toHaveLength(10);
  expect(await setup.finish("token-grant", "123456")).toBeUndefined();
  expect(await setup.prepare("token-grant", input)).toBe("code-sent");
  now = 300_000;
  expect(await setup.finish("token-grant", "123456")).toBeUndefined();
});
