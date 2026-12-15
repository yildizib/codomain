import { expect, it, vi } from "vitest";
import { readDraftLeaseSeconds } from "../modules/content/src/domain/draft-lease";
import type { DraftLeaseRow } from "../modules/content/src/infrastructure/draft-lease-schema";
import {
  discardSiteDraftLease,
  invalidateTokenDraftLeases,
  PostgresDraftLeases,
} from "../modules/content/src/infrastructure/postgres-draft-leases";
import type { SiteDraftRow } from "../modules/content/src/infrastructure/site-draft";

type EntityManager = ConstructorParameters<typeof PostgresDraftLeases>[0];

function fixture() {
  const draft: SiteDraftRow = {
    id: crypto.randomUUID(),
    siteId: crypto.randomUUID(),
    revision: 0,
    createdAt: new Date(),
  };
  const tokenId = crypto.randomUUID();
  let now = new Date("2026-01-01T00:00:00Z");
  let lease: DraftLeaseRow | null = null;
  const draftRepository = {
    findOne: vi.fn(async () => draft),
    increment: vi.fn(async () => {
      draft.revision++;
      return { affected: 1 };
    }),
  };
  const leaseRepository = {
    findOne: async () => lease,
    insert: async (row: DraftLeaseRow) => {
      lease = row;
    },
    update: async (_where: object, patch: Partial<DraftLeaseRow>) => {
      if (!lease) throw new Error("Expected a stored lease");
      lease = { ...lease, ...patch };
    },
    delete: async () => {
      lease = null;
    },
  };
  const manager = {
    transaction: (action: (transaction: EntityManager) => unknown) =>
      action(manager as unknown as EntityManager),
    getRepository: ({ options }: { options: { name: string } }) => {
      if (options.name === "SiteDraft") return draftRepository;
      if (options.name === "UploadSession") return { delete: vi.fn() };
      return leaseRepository;
    },
  } as unknown as EntityManager;
  return {
    draft,
    manager,
    tokenId,
    store: new PostgresDraftLeases(manager, 15, () => now),
    advance: (seconds: number) => {
      now = new Date(now.getTime() + seconds * 1000);
    },
    deadline: (seconds: number) => new Date(now.getTime() + seconds * 1000),
    draftRepository,
  };
}

const allowed = async () => true;
const denied = async () => false;

it("only renews holder activity and replaces expired or released lease identities", async () => {
  const { draft, tokenId, store, advance, manager } = fixture();
  const { siteId } = draft;
  const observed = { draftId: draft.id, revision: draft.revision };
  expect(await store.read(siteId, denied)).toEqual({ status: "not-found" });
  expect(await store.read(siteId, allowed)).toEqual({
    status: "read",
    ...observed,
    lease: null,
  });
  expect(
    await store.acquire(siteId, tokenId, { ...observed, revision: 2 }, allowed),
  ).toEqual({ status: "stale" });
  const acquired = await store.acquire(siteId, tokenId, observed, allowed);
  if (acquired.status !== "acquired") throw new Error("Expected the lease");
  expect(await store.acquire(siteId, tokenId, observed, allowed)).toEqual({
    status: "busy",
  });
  expect(
    await store.touch(siteId, crypto.randomUUID(), acquired, "read", allowed),
  ).toEqual({ status: "not-found" });
  expect(
    await store.touch(
      siteId,
      tokenId,
      { ...acquired, revision: 1 },
      "heartbeat",
      allowed,
    ),
  ).toEqual({ status: "stale" });
  advance(10);
  expect(
    await store.touch(siteId, tokenId, acquired, "heartbeat", allowed),
  ).toMatchObject({
    status: "renewed",
    lease: { expiresAt: "2026-01-01T00:00:25.000Z" },
  });
  advance(15);
  expect(await store.touch(siteId, tokenId, acquired, "read", allowed)).toEqual(
    { status: "stale" },
  );
  const next = await store.acquire(siteId, tokenId, observed, allowed);
  if (next.status !== "acquired")
    throw new Error("Expected a replacement lease");
  expect(next.workSessionId).not.toBe(acquired.workSessionId);
  expect(await store.touch(siteId, tokenId, next, "release", allowed)).toEqual({
    status: "released",
  });
  expect(await store.read(siteId, allowed)).toMatchObject({ lease: null });
  await discardSiteDraftLease(manager, siteId);
  expect(await store.touch(siteId, tokenId, next, "read", allowed)).toEqual({
    status: "not-found",
  });
});

it("allows only the original processing operation to commit and never extends its deadline", async () => {
  const { draft, tokenId, store, advance, deadline, manager } = fixture();
  const { siteId } = draft;
  const observed = { draftId: draft.id, revision: draft.revision };
  const acquired = await store.acquire(siteId, tokenId, observed, allowed);
  if (acquired.status !== "acquired") throw new Error("Expected the lease");
  const work = {
    siteId,
    tokenId,
    operationId: crypto.randomUUID(),
    guard: acquired,
  };
  const originalDeadline = deadline(30);
  expect(await store.startProcessing(work, deadline(0), allowed)).toEqual({
    status: "stale",
  });
  expect(await store.startProcessing(work, originalDeadline, allowed)).toEqual({
    status: "processing",
    deadline: originalDeadline,
  });
  expect(await store.startProcessing(work, deadline(45), allowed)).toEqual({
    status: "processing",
    deadline: originalDeadline,
  });
  advance(1);
  expect(
    await store.touch(siteId, tokenId, acquired, "read", allowed),
  ).toMatchObject({
    status: "read",
    lease: {
      processingUntil: originalDeadline.toISOString(),
      expiresAt: deadline(15).toISOString(),
    },
  });
  const record = vi.fn();
  expect(
    await store.forceRelease(
      siteId,
      crypto.randomUUID(),
      "finish",
      allowed,
      record,
    ),
  ).toEqual({ status: "stale" });
  expect(
    await store.forceRelease(
      siteId,
      acquired.leaseId,
      "finish",
      allowed,
      record,
    ),
  ).toEqual({ status: "finishing" });
  expect(
    await store.forceRelease(
      siteId,
      acquired.leaseId,
      "finish",
      allowed,
      record,
    ),
  ).toEqual({ status: "finishing" });
  expect(record).toHaveBeenCalledTimes(1);
  advance(15);
  const commit = vi.fn();
  expect(
    await store.finishProcessing(
      { ...work, operationId: "wrong" },
      allowed,
      commit,
    ),
  ).toEqual({ status: "stale" });
  expect(await store.finishProcessing(work, denied, commit)).toEqual({
    status: "not-found",
  });
  expect(await store.finishProcessing(work, allowed, commit)).toEqual({
    status: "committed",
  });
  expect(commit).toHaveBeenCalledExactlyOnceWith(manager);
  expect(draft.revision).toBe(1);
  expect(
    await store.forceRelease(
      siteId,
      acquired.leaseId,
      "cancel",
      allowed,
      record,
    ),
  ).toEqual({ status: "released" });
  const current = await store.acquire(
    siteId,
    tokenId,
    { ...observed, revision: 1 },
    allowed,
  );
  if (current.status !== "acquired") throw new Error("Expected a new lease");
  const newWork = { ...work, operationId: crypto.randomUUID(), guard: current };
  const expiringWork = { ...newWork, operationId: crypto.randomUUID() };
  await store.startProcessing(newWork, deadline(5), allowed);
  expect(await store.finishProcessing(newWork, allowed)).toEqual({
    status: "settled",
  });
  await store.startProcessing(expiringWork, deadline(5), allowed);
  advance(5);
  expect(
    await store.startProcessing(expiringWork, deadline(5), allowed),
  ).toEqual({ status: "stale" });
  expect(await store.finishProcessing(expiringWork, allowed, commit)).toEqual({
    status: "stale",
  });
  await invalidateTokenDraftLeases(manager, tokenId);
  expect(await store.touch(siteId, tokenId, current, "read", allowed)).toEqual({
    status: "stale",
  });
});

it("uses a 15 minute inactivity default and rejects malformed overrides", () => {
  expect(readDraftLeaseSeconds(undefined)).toBe(900);
  expect(readDraftLeaseSeconds("30")).toBe(30);
  for (const value of ["0", "-1", " 1", "1e2", "2.5", "2147483648"]) {
    expect(() => readDraftLeaseSeconds(value)).toThrow(
      "Invalid draft lease inactivity timeout",
    );
  }
});
