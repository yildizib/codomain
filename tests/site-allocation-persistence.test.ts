import { expect, it, vi } from "vitest";
import { lockVerifiedSiteOwner } from "../modules/identity/src/infrastructure/site-owner";
import { createEmptySiteDraft } from "../modules/content/src/infrastructure/site-draft";
import { lockSiteCapacity } from "../modules/usage/src/infrastructure/site-capacity";
import { recordSiteCreation } from "../modules/operations/src/infrastructure/site-activity";
import {
  pruneSiteMutationReceipts,
  runSiteMutation,
} from "../modules/operations/src/infrastructure/site-mutation-receipt";
import { PostgresSiteAllocation } from "../modules/sites/src/infrastructure/postgres-site-allocation";

const accountId = crypto.randomUUID();
const siteId = crypto.randomUUID();
const at = new Date("2026-12-15T12:00:00Z");

it("locks capacity and owner eligibility before allocating an offline site with a draft and activity", async () => {
  const repo = {
    upsert: vi.fn(),
    findOneOrFail: vi.fn().mockResolvedValue({ allocated: 0, override: null }),
    findOneByOrFail: vi.fn().mockResolvedValue({ defaultLimit: 5 }),
    findOne: vi.fn().mockResolvedValue({
      id: accountId,
      verifiedAt: at,
      deletionDueAt: null,
    }),
    findBy: vi.fn().mockResolvedValue([{ label: "taken" }]),
    insert: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 0 }),
    increment: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const manager = { getRepository: () => repo };
  const database = {
    ...manager,
    transaction: (work: (value: typeof manager) => unknown) => work(manager),
  };
  const store = new PostgresSiteAllocation(
    database as unknown as ConstructorParameters<
      typeof PostgresSiteAllocation
    >[0],
    {
      lockCapacity: lockSiteCapacity,
      lockEligibleOwner: lockVerifiedSiteOwner,
      createDraft: createEmptySiteDraft,
      recordActivity: recordSiteCreation,
    },
    new Set(["panel"]),
  );
  const input = {
    owner: { accountId, channel: "panel" },
    name: "Atlas",
    nameKey: "atlas",
    label: "atlas",
    description: null,
  } as const;
  expect(await store.create({ ...input, label: "panel" })).toEqual({
    status: "address-unavailable",
  });
  expect(await store.availableLabels(["panel"])).toEqual([]);
  expect(await store.availableLabels(["panel", "taken", "clear"])).toEqual([
    "clear",
  ]);
  const result = await store.create(input);
  expect(result.status).toBe("created");
  expect(repo.insert).toHaveBeenCalledTimes(4);
  expect(repo.insert).toHaveBeenCalledWith(
    expect.objectContaining({ accountId, state: "offline" }),
  );
  expect(repo.insert).toHaveBeenCalledWith(
    expect.objectContaining({ revision: 0 }),
  );
  expect(repo.insert).toHaveBeenCalledWith(
    expect.objectContaining({ action: "site.created", channel: "panel" }),
  );
  expect(repo.increment).toHaveBeenCalledWith({ accountId }, "allocated", 1);
  expect(repo.findOne).toHaveBeenCalledWith(
    expect.objectContaining({ lock: { mode: "pessimistic_read" } }),
  );
  repo.findOneOrFail.mockResolvedValueOnce({ allocated: 3, override: 2 });
  expect(await store.create(input)).toEqual({
    status: "capacity",
    limit: 2,
    inUse: 3,
  });
  repo.findOne.mockResolvedValueOnce({ id: accountId, verifiedAt: null });
  expect(await store.create(input)).toEqual({ status: "owner-ineligible" });
  repo.findOne.mockResolvedValueOnce({
    id: accountId,
    verifiedAt: at,
    deletionDueAt: new Date("2026-12-22T12:00:00Z"),
  });
  expect(await store.create(input)).toEqual({ status: "owner-ineligible" });
  repo.increment.mockResolvedValueOnce({ affected: 0 });
  await expect(store.create(input)).rejects.toThrow(
    "Unable to reserve the site slot.",
  );
});

it("returns the committed result for matching replays and rejects changed input until the receipt expires", async () => {
  const fingerprint = "a".repeat(64);
  const expiresAt = new Date(Date.now() + 86_400_000);
  const insert = vi.fn().mockReturnThis();
  const values = vi.fn().mockReturnThis();
  const orIgnore = vi.fn().mockReturnThis();
  const execute = vi.fn();
  const repo = {
    createQueryBuilder: () => ({ insert, values, orIgnore, execute }),
    findOneOrFail: vi
      .fn()
      .mockResolvedValueOnce({ fingerprint, expiresAt, result: null })
      .mockResolvedValueOnce({
        fingerprint,
        expiresAt,
        result: JSON.stringify({ siteId }),
      })
      .mockResolvedValueOnce({
        fingerprint: "b".repeat(64),
        expiresAt,
        result: JSON.stringify({ siteId }),
      })
      .mockResolvedValueOnce({
        fingerprint: "b".repeat(64),
        expiresAt: at,
        result: JSON.stringify({ siteId }),
      }),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const manager = { getRepository: () => repo };
  const database = {
    ...manager,
    transaction: (work: (value: typeof manager) => unknown) => work(manager),
  } as unknown as Parameters<typeof runSiteMutation>[0];
  const key = crypto.randomUUID();
  const create = vi.fn().mockResolvedValue({ siteId });
  const run = () =>
    runSiteMutation(
      database,
      accountId,
      key,
      fingerprint,
      create,
      (result) => result,
    );
  expect(await run()).toEqual({ status: "result", result: { siteId } });
  expect(await run()).toEqual({ status: "result", result: { siteId } });
  expect(await run()).toEqual({ status: "conflict" });
  expect(create).toHaveBeenCalledTimes(1);
  expect(await run()).toEqual({ status: "result", result: { siteId } });
  expect(create).toHaveBeenCalledTimes(2);
  expect(repo.update).toHaveBeenLastCalledWith(
    { accountId, key },
    expect.objectContaining({
      result: JSON.stringify({ siteId }),
      fingerprint,
    }),
  );
  await pruneSiteMutationReceipts(database, at);
  expect(repo.delete).toHaveBeenCalledWith({
    expiresAt: expect.objectContaining({ value: at }),
  });
});
