import { expect, it, vi } from "vitest";
import {
  panelRevocationsChannel,
  RedisPanelSessions,
} from "../modules/identity/src/infrastructure/redis-panel-sessions";

const details = {
  remember: false,
  device: "Desktop",
  browser: "Fixture",
  ip: "192.0.2.5",
};

async function issue(sessions: RedisPanelSessions, remember = false) {
  const result = await sessions.issueManaged(
    "customer",
    2,
    { ...details, remember },
    5,
  );
  if (result.status !== "issued") throw new Error("Expected session issuance.");
  return result;
}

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
    eval: vi.fn().mockResolvedValue(""),
    scan: vi.fn().mockResolvedValue(["0", []]),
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
  const { token, csrfToken } = await issue(sessions, true);
  const key = sessions.revocationKey(token);
  const stored: unknown = redis.eval.mock.calls[0]?.[7];
  expect(typeof stored).toBe("string");
  expect(stored).not.toContain(token);
  expect(stored).not.toContain(csrfToken);
  expect(key).not.toContain(token);
  expect(redis.eval.mock.calls[0]?.slice(1, 9)).toEqual([
    2,
    "identity:panel-sessions:customer",
    key,
    2,
    5,
    "",
    stored,
    2592000,
  ]);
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
  redis.eval.mockResolvedValue(null);
  await expect(issue(sessions)).rejects.toThrow(
    "Invalid panel session index result",
  );
});

it("atomically revokes the session and notifies its SSE watchers", async () => {
  const { redis, sessions, transaction } = fixture();
  await sessions.revoke("malformed");
  expect(redis.multi).not.toHaveBeenCalled();
  const { token } = await issue(sessions);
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

it("indexes live sessions across upgrades, limits last-activity writes and keeps replacement owner-scoped", async () => {
  const { redis, sessions, setTime } = fixture();
  const { token } = await issue(sessions);
  const key = sessions.revocationKey(token);
  const stored = redis.eval.mock.calls[0]?.[7] as string;
  redis.scan
    .mockResolvedValueOnce(["a", [key]])
    .mockResolvedValueOnce(["0", ["missing"]]);
  redis.get
    .mockResolvedValueOnce(stored)
    .mockResolvedValueOnce(null)
    .mockResolvedValue(stored);
  await sessions.indexExistingSessions();
  expect(redis.scan).toHaveBeenNthCalledWith(
    2,
    "a",
    "MATCH",
    "identity:panel-session:*",
    "COUNT",
    100,
  );
  const active = await sessions.read(token);
  if (!active) throw new Error("Expected active session.");
  await sessions.touch(token, active);
  expect(redis.eval).toHaveBeenCalledTimes(2);
  setTime(100_000);
  await sessions.touch(token, active);
  expect(redis.eval.mock.calls[2]?.slice(1)).toEqual([1, key, 100_000]);

  redis.eval.mockResolvedValueOnce(JSON.stringify([{ key, session: active }]));
  const limited = await sessions.issueManaged(
    "customer",
    2,
    details,
    5,
    "b".repeat(64),
  );
  expect(limited).toMatchObject({
    status: "session-limit",
    sessions: [
      { device: "Desktop", browser: "Fixture", id: key.split(":").at(-1) },
    ],
  });
  redis.eval.mockResolvedValueOnce("{}");
  await expect(sessions.list("customer", 2)).resolves.toEqual([]);
  expect(await sessions.revokeById("another-owner", "bad")).toBe(false);
  redis.eval.mockResolvedValueOnce(1);
  const id = key.split(":").at(-1) ?? "";
  expect(await sessions.revokeById("customer", id)).toBe(true);
  expect(redis.eval.mock.calls.at(-1)?.slice(1)).toEqual([
    2,
    "identity:panel-sessions:customer",
    key,
    panelRevocationsChannel,
  ]);
});
