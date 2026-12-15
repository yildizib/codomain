import { expect, it, vi } from "vitest";
import {
  PasswordIdentity,
  type AccountLinkRateLimiter,
  type PasswordAccountStore,
} from "../modules/identity/src/index";
import {
  createAccountLinkCipher,
  passwordIdentitySecurity,
  verifyPassword,
} from "../modules/identity/src/infrastructure/password-crypto";
import {
  accountLinkExpiry,
  meetsPasswordPolicy,
  passwordBackoffSeconds,
} from "../modules/identity/src/domain/password-account";

const now = new Date("2026-12-15T12:00:00.000Z");
const policies = { terms: "terms-v1", privacy: "privacy-v1" };

function fixture() {
  const store = {
    register: vi.fn<PasswordAccountStore["register"]>().mockResolvedValue(true),
    replaceLink: vi
      .fn<PasswordAccountStore["replaceLink"]>()
      .mockResolvedValue(),
    verifyEmail: vi
      .fn<PasswordAccountStore["verifyEmail"]>()
      .mockResolvedValue(true),
    resetPassword: vi
      .fn<PasswordAccountStore["resetPassword"]>()
      .mockResolvedValue("account-id"),
  };
  const admit = vi
    .fn<AccountLinkRateLimiter["admit"]>()
    .mockResolvedValue({ allowed: true });
  const security = {
    ...passwordIdentitySecurity,
    hashPassword: vi.fn().mockResolvedValue("stored-hash"),
  };
  const identity = new PasswordIdentity(
    store,
    security,
    { admit },
    policies,
    () => now,
  );
  return { store, admit, security, identity };
}

it("normalizes the address, requires current legal versions and does not return account existence", async () => {
  const { identity, store, security } = fixture();
  const input = {
    email: "  Owner@Example.test ",
    password: "Parolam1",
    language: "tr",
    policies,
  } as const;
  expect(
    await identity.register(
      { ...input, policies: { ...policies, privacy: "old" } },
      "192.0.2.1",
    ),
  ).toEqual({ status: "policies-required" });
  expect(security.hashPassword).not.toHaveBeenCalled();
  expect(await identity.register(input, "192.0.2.1")).toEqual({
    status: "registered",
  });
  expect(store.register).toHaveBeenCalledWith(
    expect.objectContaining({
      email: "owner@example.test",
      passwordHash: "stored-hash",
      language: "tr",
      policies,
    }),
    expect.objectContaining({
      purpose: "verify-email",
      expiresAt: accountLinkExpiry(now),
    }),
  );
  store.register.mockResolvedValue(false);
  expect(await identity.register(input, "192.0.2.1")).toEqual({
    status: "invalid-email",
  });
  expect(
    await identity.register({ ...input, email: "invalid" }, "192.0.2.1"),
  ).toEqual({ status: "invalid-email" });
});

it("counts malformed link requests by IP and never looks up a throttled address", async () => {
  const { identity, store, admit } = fixture();
  expect(
    await identity.requestLink("verify-email", "not an email", "192.0.2.1"),
  ).toEqual({ status: "accepted" });
  expect(admit).toHaveBeenLastCalledWith({
    action: "verify-email",
    ip: "192.0.2.1",
  });
  expect(store.replaceLink).not.toHaveBeenCalled();
  admit.mockResolvedValue({ allowed: false, retryAfter: 30 });
  expect(
    await identity.requestLink(
      "reset-password",
      "Owner@example.test",
      "192.0.2.1",
    ),
  ).toEqual({ status: "rate-limited", retryAfter: 30 });
  expect(store.replaceLink).not.toHaveBeenCalled();
  admit.mockResolvedValue({ allowed: true });
  expect(
    await identity.requestLink(
      "reset-password",
      "missing@example.test",
      "192.0.2.1",
    ),
  ).toEqual({ status: "accepted" });
});

it("checks reset credentials before storage and returns only link validity", async () => {
  const { identity, store, security } = fixture();
  const token = passwordIdentitySecurity.newLinkToken();
  expect(await identity.verifyEmail("short")).toBe(false);
  expect(await identity.verifyEmail(token.secret)).toBe(true);
  expect(store.verifyEmail).toHaveBeenCalledWith(
    token.digest,
    expect.any(Function),
  );
  expect(await identity.resetPassword(token.secret, "letters-only")).toEqual({
    status: "invalid-password",
  });
  expect(await identity.resetPassword("short", "Parolam2")).toEqual({
    status: "invalid-link",
  });
  expect(security.hashPassword).not.toHaveBeenCalled();
  store.resetPassword.mockResolvedValueOnce(undefined);
  expect(await identity.resetPassword(token.secret, "Parolam2")).toEqual({
    status: "invalid-link",
  });
  expect(await identity.resetPassword(token.secret, "Parolam2")).toEqual({
    status: "reset",
    accountId: "account-id",
  });
});

it("uses the approved password, expiry and failed-password delay rules", () => {
  expect(meetsPasswordPolicy("çalışmak7")).toBe(true);
  expect(meetsPasswordPolicy("12345678")).toBe(false);
  expect(meetsPasswordPolicy("test12")).toBe(false);
  expect(accountLinkExpiry(now).getTime() - now.getTime()).toBe(900_000);
  expect([4, 5, 6, 7, 8, 10].map(passwordBackoffSeconds)).toEqual([
    0, 60, 300, 900, 1800, 1800,
  ]);
});

it("hashes credentials and authenticates sealed delivery tokens against their digest", async () => {
  const stored = await passwordIdentitySecurity.hashPassword("Güvenli123");
  expect(stored).not.toContain("Güvenli123");
  expect(await verifyPassword("Güvenli123", stored)).toBe(true);
  expect(await verifyPassword("wrong", stored)).toBe(false);
  expect(await verifyPassword("Güvenli123", undefined)).toBe(false);

  const link = passwordIdentitySecurity.newLinkToken();
  const cipher = createAccountLinkCipher(Buffer.alloc(32, 5));
  const sealed = cipher.seal(link.secret, link.digest);
  expect(sealed).not.toContain(link.secret);
  expect(cipher.open(sealed, link.digest)).toBe(link.secret);
  expect(() => cipher.open(sealed, "different-digest")).toThrow();
  expect(() => cipher.open("malformed", link.digest)).toThrow(
    "Invalid encrypted account link",
  );
});
