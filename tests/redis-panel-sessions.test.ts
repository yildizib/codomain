import { expect, it, vi } from "vitest";
import {
  panelRevocationsChannel,
  RedisPanelSessions,
} from "../modules/identity/src/infrastructure/redis-panel-sessions";

function fixture() {
  const transaction = {
    del: vi.fn().mockReturnThis(),
    publish: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([
      [null, 1],
      [null, 1],
    ]),
  };
  const redis = {
    set: vi.fn().mockResolvedValue("OK"),
    get: vi.fn().mockResolvedValue(null),
    publish: vi.fn().mockResolvedValue(1),
    multi: vi.fn().mockReturnValue(transaction),
  };
  let now = 1000;
  const sessions = new RedisPanelSessions(
    redis as unknown as ConstructorParameters<typeof RedisPanelSessions>[0],
    Buffer.alloc(32, 7),
    () => now,
  );
  return {
    redis,
    transaction,
    sessions,
    setTime: (value: number) => {
      now = value;
    },
  };
}

it("keeps only session and CSRF digests in Redis and rejects expired or malformed sessions", async () => {
  const { redis, sessions, setTime } = fixture();
  const { token, csrfToken } = await sessions.issue("customer", 2);
  const key = sessions.revocationKey(token);
  const stored: unknown = redis.set.mock.calls[0]?.[1];
  expect(typeof stored).toBe("string");
  expect(stored).not.toContain(token);
  expect(stored).not.toContain(csrfToken);
  expect(key).not.toContain(token);
  expect(redis.set).toHaveBeenCalledWith(key, stored, "EX", 86400, "NX");
  expect(await sessions.read("malformed")).toBeUndefined();
  expect(redis.get).not.toHaveBeenCalled();
  expect(await sessions.read(token)).toBeUndefined();
  redis.get.mockResolvedValue("{}");
  await expect(sessions.read(token)).rejects.toThrow("Invalid panel session");
  redis.get.mockResolvedValue(stored);
  const session = await sessions.read(token);
  expect(session).toMatchObject({ accountId: "customer", sessionVersion: 2 });
  if (!session) throw new Error("Expected an active fixture session.");
  expect(sessions.matchesCsrf(session, csrfToken)).toBe(true);
  expect(sessions.matchesCsrf(session, "a".repeat(43))).toBe(false);
  expect(sessions.matchesCsrf(session, "malformed")).toBe(false);
  setTime(session.expiresAt);
  expect(await sessions.read(token)).toBeUndefined();
  redis.set.mockResolvedValue(null);
  await expect(sessions.issue("customer", 2)).rejects.toThrow(
    "unique panel session",
  );
});

it("atomically revokes the session and notifies its SSE watchers", async () => {
  const { redis, sessions, transaction } = fixture();
  await sessions.revoke("malformed");
  expect(redis.multi).not.toHaveBeenCalled();
  const { token } = await sessions.issue("customer", 2);
  await sessions.revoke(token);
  const key = sessions.revocationKey(token);
  expect(transaction.del).toHaveBeenCalledWith(key);
  expect(transaction.publish).toHaveBeenCalledWith(
    panelRevocationsChannel,
    key,
  );
  expect(transaction.exec).toHaveBeenCalledOnce();
  await sessions.invalidateAccount("customer");
  expect(redis.publish).toHaveBeenCalledWith(
    panelRevocationsChannel,
    "account:customer",
  );
  transaction.exec.mockResolvedValueOnce([
    [new Error("Redis unavailable"), null],
  ]);
  await expect(sessions.revoke(token)).rejects.toThrow("revocation failed");
});
