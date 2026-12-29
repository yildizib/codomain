import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  awaitScopedRestoreRequest,
  endScopedRestoreRun,
  markScopedRestoreRunning,
  offerScopedRestore,
  readScopedRestoreRun,
  submitScopedRestoreRequest,
} from "../modules/operations/src/infrastructure/scoped-restore-queue";

const preview = "a".repeat(64);
const run = { requestId: "request", adminId: "admin" };

function store() {
  const entries = new Map<string, { value: string; expires: number }>();
  const live = (key: string) => {
    const entry = entries.get(key);
    if (entry && entry.expires > Date.now()) return entry;
    entries.delete(key);
    return undefined;
  };
  const redis = {
    set: async (
      key: string,
      value: string,
      _unit: "EX",
      seconds: number,
      condition?: "NX",
    ) => {
      if (condition && live(key)) return null;
      entries.set(key, { value, expires: Date.now() + seconds * 1000 });
      return "OK";
    },
    get: async (key: string) => live(key)?.value ?? null,
    getdel: async (key: string) => {
      const value = live(key)?.value ?? null;
      entries.delete(key);
      return value;
    },
    del: async (key: string) => {
      const found = live(key);
      entries.delete(key);
      return found ? 1 : 0;
    },
    expire: async (key: string, seconds: number) => {
      const entry = live(key);
      if (!entry) return 0;
      entry.expires = Date.now() + seconds * 1000;
      return 1;
    },
  };
  type Store = Parameters<typeof offerScopedRestore>[0] &
    Parameters<typeof awaitScopedRestoreRequest>[0] &
    Parameters<typeof submitScopedRestoreRequest>[0] &
    Parameters<typeof readScopedRestoreRun>[0];
  return redis as unknown as Store;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("hands exactly one request to the waiting Worker", async () => {
  const redis = store();
  expect(await offerScopedRestore(redis, preview)).toBe(true);
  const waiting = awaitScopedRestoreRequest(
    redis,
    preview,
    Date.now() + 900_000,
  );
  await vi.advanceTimersByTimeAsync(120_000);
  expect(await submitScopedRestoreRequest(redis, preview, run, "first")).toBe(
    true,
  );
  expect(await submitScopedRestoreRequest(redis, preview, run, "second")).toBe(
    false,
  );
  expect(await readScopedRestoreRun(redis, run)).toBe("queued");
  await vi.advanceTimersByTimeAsync(1000);
  expect(await waiting).toBe("first");
});

it("queues nothing when no Worker waits for that preview", async () => {
  const redis = store();
  expect(await submitScopedRestoreRequest(redis, preview, run, "first")).toBe(
    false,
  );
  expect(await readScopedRestoreRun(redis, run)).toBeUndefined();
});

it("refuses a second Worker and drops a request left for an earlier one", async () => {
  const redis = store();
  await offerScopedRestore(redis, preview);
  expect(await offerScopedRestore(redis, preview)).toBe(false);
  await submitScopedRestoreRequest(redis, preview, run, "abandoned");
  expect(await offerScopedRestore(redis, preview)).toBe(true);
  const waiting = awaitScopedRestoreRequest(redis, preview, Date.now() + 5000);
  await vi.advanceTimersByTimeAsync(6000);
  expect(await waiting).toBeUndefined();
});

it("closes the slot at its deadline", async () => {
  const redis = store();
  await offerScopedRestore(redis, preview);
  const waiting = awaitScopedRestoreRequest(redis, preview, Date.now() + 5000);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await waiting).toBeUndefined();
  expect(await submitScopedRestoreRequest(redis, preview, run, "late")).toBe(
    false,
  );
});

it("still accepts a request whose slot was taken just before the deadline", async () => {
  const redis = store();
  const now = Date.now();
  await offerScopedRestore(redis, preview);
  const set = redis.set;
  redis.set = (async (...input: Parameters<typeof set>) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return set(...input);
  }) as typeof set;
  const waiting = awaitScopedRestoreRequest(redis, preview, now + 5000);
  await vi.advanceTimersByTimeAsync(4500);
  const submitted = submitScopedRestoreRequest(redis, preview, run, "first");
  await vi.advanceTimersByTimeAsync(5000);
  expect(await submitted).toBe(true);
  expect(await waiting).toBe("first");
});

it("stops waiting when the taken slot never delivers a request", async () => {
  const redis = store();
  await offerScopedRestore(redis, preview);
  const waiting = awaitScopedRestoreRequest(
    redis,
    preview,
    Date.now() + 900_000,
  );
  await vi.advanceTimersByTimeAsync(60_000);
  await redis.getdel(`codomain:admin:scoped-restore-slot:${preview}`);
  await vi.advanceTimersByTimeAsync(32_000);
  expect(await waiting).toBeUndefined();
});

it("reports live progress only to its administrator and lets a dead run lapse", async () => {
  const redis = store();
  await markScopedRestoreRunning(redis, run);
  expect(await readScopedRestoreRun(redis, run)).toBe("running");
  expect(
    await readScopedRestoreRun(redis, { ...run, adminId: "other" }),
  ).toBeUndefined();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(await readScopedRestoreRun(redis, run)).toBeUndefined();
  await markScopedRestoreRunning(redis, run);
  await endScopedRestoreRun(redis, run);
  expect(await readScopedRestoreRun(redis, run)).toBeUndefined();
});
