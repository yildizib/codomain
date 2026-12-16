import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  QueryFailedError,
  type EntityManager,
  type EntitySchema,
} from "../modules/sites/node_modules/typeorm";
import { expect, it, vi } from "vitest";
import { ChangeSiteAddress } from "../modules/sites/src/application/change-site-address";
import { PostgresSiteAddress } from "../modules/sites/src/infrastructure/postgres-site-address";
import {
  listOwnedSites,
  PostgresSiteTrash,
} from "../modules/sites/src/infrastructure/postgres-site-trash";
import {
  finalizeSiteDeletion,
  PostgresSitePurge,
} from "../modules/sites/src/infrastructure/postgres-site-purge";
import { deleteSiteDraft } from "../modules/content/src/infrastructure/site-draft";
import {
  listPendingSiteDeletions,
  markSiteDeletionProtected,
  protectSiteDeletion,
  recordPendingSiteDeletion,
} from "../modules/operations/src/infrastructure/site-deletion-ledger";
import { readSiteAddressChangeLimit } from "../modules/usage/src/infrastructure/site-address-limit";
import { lockSiteCapacity } from "../modules/usage/src/infrastructure/site-capacity";
import { sweepSiteDeletions } from "../apps/worker/src/site-deletion";

const owner = { accountId: crypto.randomUUID(), channel: "panel" } as const;
const siteId = crypto.randomUUID();
const now = new Date();
const activeSite = {
  id: siteId,
  name: "Atlas",
  state: "offline",
  linkGeneration: 0,
  trashExpiresAt: null,
};
const trashedSite = {
  ...activeSite,
  state: "trash",
  trashExpiresAt: new Date(now.getTime() + 100_000),
};

function databaseStub(repositories: Record<string, object>) {
  const manager = {
    getRepository(entity: EntitySchema | string) {
      const name = typeof entity === "string" ? entity : entity.options.name;
      const repository = repositories[name];
      if (!repository) throw new Error(`Unexpected repository: ${name}`);
      return repository;
    },
    transaction: (run: (value: EntityManager) => unknown) =>
      run(manager as unknown as EntityManager),
  };
  return manager as unknown as EntityManager;
}

it("applies the rolling limit to new addresses without blocking a valid reversion", async () => {
  const saved = { ...activeSite, state: "online" };
  const sites = {
    findOne: vi.fn().mockResolvedValue(saved),
    increment: vi.fn(),
  };
  const claims = {
    findOneByOrFail: vi.fn().mockResolvedValue({ label: "atlas" }),
    findOne: vi.fn().mockResolvedValue(null),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    insert: vi.fn(),
  };
  const history = { countBy: vi.fn().mockResolvedValue(0), insert: vi.fn() };
  const settings = { findBy: vi.fn().mockResolvedValue([]) };
  const manager = databaseStub({
    Site: sites,
    HostnameClaim: claims,
    SiteAddressChange: history,
    SiteAddressLimit: settings,
  });
  const availableLabels = vi
    .fn()
    .mockImplementation(async (labels: string[]) => labels.slice(0, 5));
  const eligible = vi.fn().mockResolvedValue(true);
  const useCase = new ChangeSiteAddress(
    new PostgresSiteAddress(
      manager,
      {
        lockEligibleOwner: eligible,
        addressChangeLimit: readSiteAddressChangeLimit,
        availableLabels,
      },
      new Set(["panel"]),
    ),
  );
  const change = (label: string) => useCase.execute(owner, siteId, label);
  expect(await change("??")).toEqual({ status: "invalid-address" });
  expect(await change("ATLAS")).toEqual({
    status: "unchanged",
    label: "atlas",
  });
  expect(await change("panel")).toEqual({
    status: "address-unavailable",
    suggestions: ["panel-2", "panel-3", "panel-4", "panel-5", "panel-6"],
  });
  sites.findOne.mockResolvedValueOnce(null);
  expect(await change("other")).toEqual({ status: "not-found" });
  eligible.mockResolvedValueOnce(false);
  expect(await change("other")).toEqual({ status: "owner-ineligible" });
  expect(await change("other")).toEqual({ status: "changed", label: "other" });
  expect(sites.increment).toHaveBeenCalledExactlyOnceWith(
    { id: siteId },
    "linkGeneration",
    1,
  );
  expect(history.insert).toHaveBeenLastCalledWith(
    expect.objectContaining({
      fromLabel: "atlas",
      toLabel: "other",
      reversion: false,
    }),
  );
  history.countBy.mockResolvedValue(3);
  expect(await change("later")).toEqual({ status: "change-limit", limit: 3 });
  claims.findOne.mockResolvedValueOnce({ label: "prior" });
  expect(await change("prior")).toEqual({ status: "changed", label: "prior" });
  expect(history.insert).toHaveBeenLastCalledWith(
    expect.objectContaining({ toLabel: "prior", reversion: true }),
  );
  settings.findBy.mockResolvedValue([
    { scope: "default", limit: 1 },
    { scope: owner.accountId, limit: 5 },
  ]);
  expect(await readSiteAddressChangeLimit(manager, owner.accountId)).toBe(5);
  expect(await readSiteAddressChangeLimit(manager, crypto.randomUUID())).toBe(
    1,
  );
  claims.update.mockResolvedValue({ affected: 0 });
  claims.insert.mockRejectedValue(
    new QueryFailedError(
      "fixture",
      [],
      Object.assign(new Error("duplicate"), {
        code: "23505",
        constraint: "pk_sites_hostname_label",
      }),
    ),
  );
  expect(await change("occupied")).toMatchObject({
    status: "address-unavailable",
  });
  claims.insert.mockRejectedValue(new Error("connection"));
  await expect(change("occupied")).rejects.toThrow("connection");
});

it("releases capacity once on trash and reacquires it only for an eligible offline restoration", async () => {
  const sites = { findOne: vi.fn(), update: vi.fn(), find: vi.fn() };
  const claims = {
    findOneByOrFail: vi.fn().mockResolvedValue({ label: "atlas" }),
    findBy: vi.fn().mockResolvedValue([{ siteId, label: "atlas" }]),
  };
  const capacity = {
    upsert: vi.fn(),
    findOneOrFail: vi.fn().mockResolvedValue({ allocated: 1, override: 5 }),
    increment: vi.fn().mockResolvedValue({ affected: 1 }),
    decrement: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const manager = databaseStub({
    Site: sites,
    HostnameClaim: claims,
    SiteCapacity: capacity,
  });
  const activity = vi.fn();
  const eligible = vi.fn().mockResolvedValue(true);
  const discardDraftLease = vi.fn();
  const store = new PostgresSiteTrash(manager, {
    lockCapacity: lockSiteCapacity,
    lockEligibleOwner: eligible,
    discardDraftLease,
    recordActivity: activity,
  });
  const change = (action: "trash" | "restore") =>
    store.change(owner, siteId, action);
  sites.find.mockResolvedValueOnce([]).mockResolvedValue([activeSite]);
  expect(await listOwnedSites(manager, owner.accountId)).toEqual([]);
  expect(await listOwnedSites(manager, owner.accountId)).toEqual([
    {
      id: siteId,
      name: "Atlas",
      label: "atlas",
      state: "offline",
      trashExpiresAt: null,
    },
  ]);
  expect(
    await store.change({ ...owner, channel: "mcp" }, siteId, "restore"),
  ).toEqual({ status: "not-found" });
  eligible.mockResolvedValueOnce(false);
  expect(await change("trash")).toEqual({ status: "owner-ineligible" });
  sites.findOne
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...trashedSite, state: "purging" })
    .mockResolvedValueOnce(activeSite);
  expect(await change("trash")).toEqual({ status: "not-found" });
  expect(await change("restore")).toEqual({ status: "not-found" });
  expect(await change("trash")).toMatchObject({
    status: "trashed",
    expiresAt: expect.any(Date),
  });
  expect(discardDraftLease).toHaveBeenCalledExactlyOnceWith(manager, siteId);
  expect(sites.update).toHaveBeenLastCalledWith(
    siteId,
    expect.objectContaining({ state: "trash", linkGeneration: 1 }),
  );
  expect(capacity.decrement).toHaveBeenCalledExactlyOnceWith(
    { accountId: owner.accountId },
    "allocated",
    1,
  );
  sites.findOne.mockResolvedValue(trashedSite);
  expect(await change("trash")).toEqual({
    status: "trashed",
    expiresAt: trashedSite.trashExpiresAt,
  });
  sites.findOne.mockResolvedValueOnce({
    ...trashedSite,
    trashExpiresAt: new Date(0),
  });
  expect(await change("restore")).toEqual({ status: "not-restorable" });
  capacity.findOneOrFail.mockResolvedValueOnce({ allocated: 5, override: 5 });
  expect(await change("restore")).toEqual({
    status: "capacity",
    inUse: 5,
    limit: 5,
  });
  expect(await change("restore")).toEqual({
    status: "restored",
    label: "atlas",
  });
  expect(capacity.increment).toHaveBeenCalledExactlyOnceWith(
    { accountId: owner.accountId },
    "allocated",
    1,
  );
  expect(sites.update).toHaveBeenLastCalledWith(siteId, {
    state: "offline",
    trashExpiresAt: null,
  });
  expect(activity.mock.calls.map((call) => call[4])).toEqual([
    "site.trashed",
    "site.restored",
  ]);
});

it("keeps purge pending until an independent immutable record is durable and finalizes in order", async () => {
  const sites = {
    findOne: vi.fn().mockResolvedValue(trashedSite),
    find: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const claims = {
    findOneByOrFail: vi.fn().mockResolvedValue({ label: "atlas" }),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const pending = { siteId, requestedAt: now };
  const ledger = {
    insert: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    find: vi.fn().mockResolvedValue([pending]),
  };
  const drafts = { delete: vi.fn() };
  const history = { delete: vi.fn() };
  const manager = databaseStub({
    Site: sites,
    HostnameClaim: claims,
    SiteDeletionLedger: ledger,
    SiteDraft: drafts,
    SiteAddressChange: history,
  });
  const eligible = vi.fn().mockResolvedValue(true);
  const purge = new PostgresSitePurge(manager, {
    lockEligibleOwner: eligible,
    recordPending: recordPendingSiteDeletion,
  });
  expect(
    (await purge.confirm({ ...owner, channel: "mcp" }, siteId, "atlas")).status,
  ).toBe("not-found");
  eligible.mockResolvedValueOnce(false);
  expect((await purge.confirm(owner, siteId, "atlas")).status).toBe(
    "owner-ineligible",
  );
  sites.findOne.mockResolvedValueOnce(activeSite);
  expect((await purge.confirm(owner, siteId, "atlas")).status).toBe(
    "not-found",
  );
  expect((await purge.confirm(owner, siteId, "ATLAS")).status).toBe(
    "confirmation-mismatch",
  );
  expect((await purge.confirm(owner, siteId, "atlas")).status).toBe(
    "deletion-pending",
  );
  expect(ledger.insert).toHaveBeenCalledExactlyOnceWith({
    siteId,
    requestedAt: expect.any(Date),
  });
  sites.findOne.mockResolvedValueOnce({ ...trashedSite, state: "purging" });
  expect((await purge.confirm(owner, siteId, "atlas")).status).toBe(
    "deletion-pending",
  );
  expect(ledger.insert).toHaveBeenCalledTimes(1);
  sites.find
    .mockResolvedValueOnce([{ id: siteId, accountId: owner.accountId }])
    .mockResolvedValue([]);
  await purge.expire(now);
  expect(ledger.insert).toHaveBeenLastCalledWith(pending);
  expect(await listPendingSiteDeletions(manager)).toEqual([pending]);
  const directory = await mkdtemp(join(tmpdir(), "codomain-ledger-test-"));
  const workerDatabase = { manager } as Parameters<
    typeof sweepSiteDeletions
  >[0];
  const verifyMount = vi.fn().mockResolvedValue(undefined);
  try {
    await sweepSiteDeletions(workerDatabase, undefined, verifyMount);
    expect(drafts.delete).not.toHaveBeenCalled();
    verifyMount.mockRejectedValueOnce(new Error("mount missing"));
    await expect(
      sweepSiteDeletions(workerDatabase, directory, verifyMount),
    ).rejects.toThrow("mount missing");
    await expect(
      sweepSiteDeletions(
        workerDatabase,
        join(directory, "unmounted"),
        verifyMount,
      ),
    ).rejects.toMatchObject({ code: "ENOENT" });
    expect(drafts.delete).not.toHaveBeenCalled();
    await expect(
      protectSiteDeletion(directory, { ...pending, siteId: "../invalid" }),
    ).rejects.toThrow("Invalid deletion record site ID");
    await sweepSiteDeletions(workerDatabase, directory, verifyMount);
    expect(await readFile(join(directory, `site-${siteId}.json`), "utf8")).toBe(
      JSON.stringify({ kind: "site", id: siteId, at: now }),
    );
    expect(drafts.delete).toHaveBeenCalledExactlyOnceWith({ siteId });
    expect(sites.delete).toHaveBeenCalledExactlyOnceWith({ id: siteId });
    expect(ledger.update).toHaveBeenCalledTimes(1);
    await protectSiteDeletion(directory, pending);
    await expect(
      protectSiteDeletion(directory, { ...pending, requestedAt: new Date(0) }),
    ).rejects.toThrow("does not match");
    sites.findOne.mockResolvedValueOnce(null);
    await finalizeSiteDeletion(
      manager,
      siteId,
      deleteSiteDraft,
      markSiteDeletionProtected,
    );
    expect(drafts.delete).toHaveBeenCalledTimes(1);
  } finally {
    await rm(directory, { recursive: true });
  }
});
