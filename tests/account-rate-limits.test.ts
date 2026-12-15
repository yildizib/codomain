import { expect, it, vi } from "vitest";
import { readIdentityRuntime } from "../modules/identity/src/infrastructure/deployment";
import { RedisAccountLinkLimiter } from "../modules/identity/src/infrastructure/redis-account-link-limiter";
import { RedisPasswordAttempts } from "../modules/identity/src/infrastructure/redis-password-attempts";

const key = Buffer.alloc(32, 11);
const ip = "203.0.113.9";
const email = "customer@example.test";
const window = { attempts: 2, windowSeconds: 10 };
const limits = {
  register: { ip: window },
  "verify-email": { ip: window, email: window },
  "reset-password": { ip: window, email: window },
};

function fixture() {
  const redis = {
    eval: vi.fn().mockResolvedValue(0),
    del: vi.fn().mockResolvedValue(1),
  };
  return {
    mocks: redis,
    redis: redis as unknown as ConstructorParameters<
      typeof RedisAccountLinkLimiter
    >[0],
  };
}

it("uses private and isolated counters and executes one atomic admission for both link limits", async () => {
  const { mocks, redis } = fixture();
  expect(
    () => new RedisAccountLinkLimiter(redis, limits, Buffer.alloc(1)),
  ).toThrow();
  expect(
    () =>
      new RedisAccountLinkLimiter(
        redis,
        { ...limits, register: { ip: { ...window, attempts: 0 } } },
        key,
      ),
  ).toThrow();
  const limiter = new RedisAccountLinkLimiter(redis, limits, key);
  await expect(limiter.admit({ action: "register", ip })).resolves.toEqual({
    allowed: true,
  });
  const registered = mocks.eval.mock.calls[0];
  expect(registered?.slice(1)).toEqual([
    1,
    expect.stringMatching(/^identity:attempt:register:ip:/),
    2,
    10,
  ]);
  mocks.eval.mockResolvedValueOnce(8);
  await expect(
    limiter.admit({ action: "reset-password", ip, email }),
  ).resolves.toEqual({ allowed: false, retryAfter: 8 });
  const reset = mocks.eval.mock.calls[1];
  expect(reset?.slice(1)).toEqual([
    2,
    expect.stringMatching(/reset-password:ip:/),
    expect.stringMatching(/reset-password:email:/),
    2,
    10,
    2,
    10,
  ]);
  expect(JSON.stringify(reset)).not.toContain(ip);
  expect(JSON.stringify(reset)).not.toContain(email);
  mocks.eval.mockResolvedValueOnce(-1);
  await expect(limiter.admit({ action: "verify-email", ip })).rejects.toThrow(
    "Invalid identity rate limit result",
  );
});

it("clears only the account failure counter after successful authentication", async () => {
  const { mocks, redis } = fixture();
  expect(() => new RedisPasswordAttempts(redis, Buffer.alloc(1))).toThrow();
  const attempts = new RedisPasswordAttempts(redis, key);
  mocks.eval.mockResolvedValueOnce([300, 6]);
  expect(await attempts.failed(ip, email, true)).toEqual({
    retryAfter: 300,
    accountFailures: 6,
  });
  const call = mocks.eval.mock.calls[0];
  expect(call?.slice(1)).toEqual([
    2,
    expect.stringMatching(/:ip:/),
    expect.stringMatching(/:email:/),
    60,
    300,
    900,
    1800,
    "known",
  ]);
  expect(JSON.stringify(call)).not.toContain(email);
  expect(await attempts.retryAfter(ip, undefined)).toBe(0);
  expect(mocks.eval.mock.calls[1]?.slice(1)).toEqual([1, call?.[2]]);
  await attempts.succeeded(email);
  expect(mocks.del).toHaveBeenCalledExactlyOnceWith(call?.[3]);
  mocks.eval.mockResolvedValueOnce("0");
  await expect(attempts.retryAfter(ip, email)).rejects.toThrow(
    "Invalid password throttle result",
  );
});

it("allows HTTP only on loopback and requires a full-strength key and Redis host", () => {
  const env = { CODOMAIN_IDENTITY_KEY: key.toString("hex") };
  expect(() => readIdentityRuntime({ CODOMAIN_IDENTITY_KEY: "bad" })).toThrow();
  expect(() => readIdentityRuntime(env)).toThrow("PANEL_ORIGIN");
  expect(() =>
    readIdentityRuntime({
      ...env,
      CODOMAIN_PANEL_ORIGIN: "http://example.test",
    }),
  ).toThrow("HTTPS");
  expect(() =>
    readIdentityRuntime({
      ...env,
      CODOMAIN_PANEL_ORIGIN: "https://example.test/account",
    }),
  ).toThrow("exact");
  expect(() =>
    readIdentityRuntime({
      ...env,
      CODOMAIN_PANEL_ORIGIN: "http://localhost:8080",
    }),
  ).toThrow("REDIS_HOST");
  expect(
    readIdentityRuntime({
      ...env,
      CODOMAIN_PANEL_ORIGIN: "http://localhost:8080",
      CODOMAIN_REDIS_HOST: "redis",
    }),
  ).toEqual({
    key,
    panelOrigin: "http://localhost:8080",
    redisHost: "redis",
  });
});
