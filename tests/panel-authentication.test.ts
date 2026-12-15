import { expect, it, vi } from "vitest";
import { PanelAuthentication } from "../modules/identity/src/index";

const account = {
  id: "customer",
  passwordHash: "stored-hash",
  sessionVersion: 2,
  verifiedAt: null,
};
const session = {
  accountId: account.id,
  sessionVersion: account.sessionVersion,
  csrfDigest: "digest",
  expiresAt: 1,
};

function fixture() {
  const accounts = {
    findByEmail: vi.fn().mockResolvedValue(account),
    findById: vi.fn().mockResolvedValue(account),
  };
  const attempts = {
    retryAfter: vi.fn().mockResolvedValue(0),
    failed: vi.fn().mockResolvedValue(0),
    succeeded: vi.fn().mockResolvedValue(undefined),
  };
  const sessions = {
    issue: vi.fn().mockResolvedValue({ token: "session", csrfToken: "csrf" }),
    read: vi.fn().mockResolvedValue(session),
    matchesCsrf: vi.fn().mockReturnValue(true),
    revoke: vi.fn().mockResolvedValue(undefined),
  };
  const verify = vi.fn().mockResolvedValue(true);
  return {
    accounts,
    attempts,
    sessions,
    verify,
    authentication: new PanelAuthentication(
      accounts,
      attempts,
      sessions,
      verify,
    ),
  };
}

it("applies cooldown before password work and tracks invalid credentials without issuing a session", async () => {
  const { authentication, accounts, attempts, sessions, verify } = fixture();
  attempts.retryAfter.mockResolvedValueOnce(30);
  expect(
    await authentication.signIn("Demo@example.test", "wrong", "127.0.0.1"),
  ).toEqual({
    status: "rate-limited",
    retryAfter: 30,
  });
  expect(accounts.findByEmail).not.toHaveBeenCalled();
  expect(verify).not.toHaveBeenCalled();
  accounts.findByEmail.mockResolvedValue(null);
  verify.mockResolvedValue(false);
  expect(
    await authentication.signIn("Demo@example.test", "wrong", "127.0.0.1"),
  ).toEqual({
    status: "invalid-credentials",
  });
  expect(verify).toHaveBeenCalledWith("wrong", undefined);
  expect(attempts.failed).toHaveBeenCalledWith(
    "127.0.0.1",
    "demo@example.test",
  );
  attempts.failed.mockResolvedValueOnce(60);
  expect(
    await authentication.signIn("Demo@example.test", "wrong", "127.0.0.1"),
  ).toEqual({
    status: "rate-limited",
    retryAfter: 60,
  });
  expect(sessions.issue).not.toHaveBeenCalled();
});

it("issues an unverified session and detects verification and password reset from current account state", async () => {
  const { authentication, accounts, attempts, sessions } = fixture();
  expect(
    await authentication.signIn("Demo@example.test", "correct", "127.0.0.1"),
  ).toEqual({
    status: "signed-in",
    verified: false,
    token: "session",
    csrfToken: "csrf",
  });
  expect(attempts.succeeded).toHaveBeenCalledWith("demo@example.test");
  expect(sessions.issue).toHaveBeenCalledWith(
    account.id,
    account.sessionVersion,
  );
  expect(await authentication.read("session")).toEqual({
    session,
    verified: false,
  });
  accounts.findById.mockResolvedValue({ ...account, verifiedAt: new Date() });
  expect(await authentication.read("session")).toEqual({
    session,
    verified: true,
  });
  accounts.findById.mockResolvedValue({ ...account, sessionVersion: 3 });
  expect(await authentication.read("session")).toBeUndefined();
});

it("rejects missing and mismatched CSRF sessions before revocation", async () => {
  const { authentication, sessions } = fixture();
  sessions.read.mockResolvedValueOnce(undefined);
  sessions.matchesCsrf.mockReturnValueOnce(false);
  expect(await authentication.signOut("unknown", "csrf")).toBe(false);
  expect(await authentication.signOut("session", "wrong")).toBe(false);
  expect(sessions.revoke).not.toHaveBeenCalled();
  expect(await authentication.signOut("session", "csrf")).toBe(true);
  expect(sessions.revoke).toHaveBeenCalledWith("session");
});
