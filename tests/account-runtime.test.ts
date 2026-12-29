import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { createAccountRuntime } from "../apps/api/src/account-runtime";

const dependencies = vi.hoisted(() => ({
  accountRead: vi.fn(),
  mutation: vi.fn(),
  address: vi.fn(),
  trash: vi.fn(),
  purge: vi.fn(),
  catalog: vi.fn(),
  owner: vi.fn(),
  activeSite: vi.fn(),
  linkSite: vi.fn(),
  online: vi.fn(),
  indexing: vi.fn(),
  activity: vi.fn(),
  transaction: vi.fn(),
  snapshot: vi.fn(),
  draft: vi.fn(),
  draftLease: vi.fn(),
  publish: vi.fn(),
  preview: vi.fn(),
  draftRouting: vi.fn(),
  snapshotPaths: vi.fn(),
  ensureDraftLink: vi.fn(),
  reset: vi.fn(),
  storage: vi.fn(),
  generations: vi.fn(),
  heads: vi.fn(),
  traffic: vi.fn(),
  storageLimits: vi.fn(),
  storageUsed: vi.fn(),
  initialized: vi.fn().mockResolvedValue(undefined),
  destroyed: vi.fn().mockResolvedValue(undefined),
  subscribed: vi.fn().mockResolvedValue(1),
  disconnect: vi.fn(),
  subscriber: { instance: undefined as EventEmitter | undefined },
}));

vi.mock("../apps/api/node_modules/ioredis", () => ({
  Redis: class extends EventEmitter {
    status = "ready";
    duplicate() {
      const subscriber = new (this.constructor as new () => EventEmitter)();
      dependencies.subscriber.instance = subscriber;
      return subscriber;
    }
    subscribe = dependencies.subscribed;
    disconnect = dependencies.disconnect;
    scan = vi.fn().mockResolvedValue(["0", []]);
  },
}));

vi.mock("../modules/operations/dist/composition.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../modules/operations/src/composition")
    >();
  return {
    ...original,
    createLocalDataSource: () => ({
      initialize: dependencies.initialized,
      destroy: dependencies.destroyed,
      manager: {},
      transaction: dependencies.transaction,
    }),
    runSiteMutation: (...args: unknown[]) => dependencies.mutation(...args),
    recordSiteActivity: dependencies.activity,
  };
});
vi.mock("../modules/sites/dist/composition.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listOwnedSites: dependencies.catalog,
  readSiteLinkGenerations: dependencies.generations,
  lockOwnedActiveSite: dependencies.activeSite,
  lockDraftLinkSite: dependencies.linkSite,
  setOwnedSiteOnline: dependencies.online,
  setSiteLiveIndexing: dependencies.indexing,
  createSiteCommands: () => ({
    address: { execute: dependencies.address },
    trash: { change: dependencies.trash },
    hostname: (label: string) => `${label}.codomain.test`,
  }),
  PostgresSiteAddress: class {
    change = dependencies.address;
  },
  PostgresSiteTrash: class {
    change = dependencies.trash;
  },
  PostgresSitePurge: class {
    confirm = dependencies.purge;
  },
}));
vi.mock("../modules/identity/dist/composition.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  lockVerifiedSiteOwner: dependencies.owner,
}));
vi.mock("../modules/content/dist/composition.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  verifySnapshotAvailability: dependencies.snapshot,
  readRetainedStorageUsage: dependencies.storageUsed,
  readSiteDraft: dependencies.draft,
  readContentLimit: async (
    _manager: unknown,
    _accountId: string,
    _resource: string,
    fallback: number,
  ) => fallback,
  saveDraftRouting: dependencies.draftRouting,
  listSnapshotPaths: dependencies.snapshotPaths,
  PostgresDraftLeases: class {
    read = dependencies.draftLease;
  },
}));
vi.mock(
  "../modules/publishing/dist/composition.js",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    changePublication: dependencies.publish,
    issueVersionPreview: dependencies.preview,
    ensureDraftLink: dependencies.ensureDraftLink,
    resetDraftVersion: dependencies.reset,
    readSiteVersionHeads: dependencies.heads,
  }),
);
vi.mock("../modules/usage/dist/composition.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  lockStorageCapacity: dependencies.storage,
  readSiteTrafficMonths: dependencies.traffic,
  readStorageLimits: dependencies.storageLimits,
}));

vi.mock("../modules/identity/dist/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  PanelAuthentication: class {
    read = dependencies.accountRead;
  },
}));

const env = {
  CODOMAIN_IDENTITY_KEY: "a".repeat(64),
  CODOMAIN_PANEL_ORIGIN: "https://panel.example.test",
  CODOMAIN_TERMS_VERSION: "terms-v1",
  CODOMAIN_PRIVACY_VERSION: "privacy-v1",
  CODOMAIN_REDIS_HOST: "redis",
};
const token = "b".repeat(43);
it("saves guarded draft routes without touching live selection and keeps a valid preview route", async () => {
  const runtime = await createAccountRuntime(env);
  if (!runtime) throw new Error("Expected configured runtime");
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const manager = {};
  const settings = { spa: true, redirects: [], sitemapRoutes: [] };
  const input = { draftId, revision: 2, settings };
  dependencies.transaction.mockImplementation((run) => run(manager));
  dependencies.mutation.mockImplementation(
    async (_db, _owner, _key, _hash, run, parse) => ({
      status: "result",
      result: parse(await run(manager)),
    }),
  );
  dependencies.owner.mockResolvedValue(true);
  dependencies.activeSite.mockResolvedValue(true);
  dependencies.linkSite.mockResolvedValue({ label: "fixture", generation: 4 });
  dependencies.draft.mockResolvedValue({
    id: draftId,
    revision: 2,
    settings: {},
  });
  dependencies.draftLease.mockResolvedValue({
    status: "read",
    draftId,
    revision: 2,
    lease: null,
  });
  dependencies.draftRouting.mockResolvedValue({
    status: "saved",
    draftId,
    revision: 3,
  });
  dependencies.snapshotPaths.mockResolvedValue(new Set(["index.html"]));
  try {
    dependencies.activeSite.mockResolvedValueOnce(false);
    expect(await runtime.readDraftRouting(accountId, siteId)).toBeUndefined();
    expect(await runtime.readDraftRouting(accountId, siteId)).toEqual({
      draftId,
      revision: 2,
      settings: { ...settings, spa: false },
    });
    dependencies.owner.mockResolvedValueOnce(false);
    expect(
      await runtime.updateDraftRouting(accountId, siteId, key, input),
    ).toMatchObject({ result: { status: "not-found" } });
    dependencies.linkSite.mockResolvedValueOnce(undefined);
    expect(
      await runtime.updateDraftRouting(accountId, siteId, key, input),
    ).toMatchObject({ result: { status: "not-found" } });
    dependencies.draftLease.mockResolvedValueOnce({
      status: "read",
      draftId,
      revision: 2,
      lease: {},
    });
    expect(
      await runtime.updateDraftRouting(accountId, siteId, key, input),
    ).toMatchObject({ result: { status: "busy" } });
    expect(
      await runtime.updateDraftRouting(accountId, siteId, key, {
        ...input,
        revision: 0,
      }),
    ).toMatchObject({ result: { status: "stale" } });
    expect(
      await runtime.updateDraftRouting(accountId, siteId, key, input),
    ).toMatchObject({ result: { status: "saved", revision: 3 } });
    expect(dependencies.ensureDraftLink).toHaveBeenCalledWith(
      manager,
      siteId,
      draftId,
      4,
    );
    expect(dependencies.publish).not.toHaveBeenCalled();
  } finally {
    await runtime.onApplicationShutdown();
  }
});
it("audits each actual live indexing change and keeps owner-scoped reads and replay", async () => {
  const runtime = await createAccountRuntime(env);
  if (!runtime) throw new Error("Expected configured runtime");
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const manager = {};
  dependencies.transaction.mockImplementation((run) => run(manager));
  dependencies.mutation.mockImplementation(
    async (_db, _owner, _key, _hash, run, parse) => ({
      status: "result",
      result: parse(await run(manager)),
    }),
  );
  dependencies.owner.mockResolvedValue(true);
  dependencies.activeSite.mockResolvedValue(true);
  dependencies.linkSite.mockResolvedValue({ liveIndexing: true });
  try {
    dependencies.owner.mockResolvedValueOnce(false);
    expect(await runtime.readSiteIndexing(accountId, siteId)).toBeUndefined();
    expect(await runtime.readSiteIndexing(accountId, siteId)).toEqual({
      enabled: true,
    });
    expect(dependencies.linkSite).toHaveBeenLastCalledWith(
      manager,
      accountId,
      siteId,
      "pessimistic_read",
    );
    dependencies.owner.mockResolvedValueOnce(false);
    expect(
      await runtime.updateSiteIndexing(accountId, siteId, key, false),
    ).toMatchObject({ result: { status: "not-found" } });
    dependencies.linkSite.mockResolvedValueOnce(undefined);
    expect(
      await runtime.updateSiteIndexing(accountId, siteId, key, false),
    ).toMatchObject({ result: { status: "not-found" } });
    expect(
      await runtime.updateSiteIndexing(accountId, siteId, key, true),
    ).toMatchObject({ result: { enabled: true } });
    expect(dependencies.indexing).not.toHaveBeenCalled();
    expect(
      await runtime.updateSiteIndexing(accountId, siteId, key, false),
    ).toMatchObject({ result: { enabled: false } });
    expect(dependencies.indexing).toHaveBeenCalledExactlyOnceWith(
      manager,
      accountId,
      siteId,
      false,
    );
    expect(dependencies.activity).toHaveBeenCalledExactlyOnceWith(
      manager,
      { accountId, channel: "panel" },
      siteId,
      expect.any(Date),
      "site.indexing-disabled",
    );
    const replay = dependencies.mutation.mock.lastCall?.[6] as {
      authorize: (manager: object) => Promise<boolean>;
    };
    expect(await replay.authorize(manager)).toBe(true);
  } finally {
    await runtime.onApplicationShutdown();
  }
});
it("authorizes publication and replay and keeps explicit replacement inside the live transaction", async () => {
  const runtime = await createAccountRuntime(env);
  if (!runtime) throw new Error("Expected configured runtime");
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const manager = {};
  dependencies.mutation.mockImplementation(
    async (_db, _owner, _key, _hash, run, parse) => ({
      status: "result",
      result: parse(await run(manager)),
    }),
  );
  dependencies.owner.mockResolvedValue(true);
  dependencies.activeSite.mockResolvedValue(true);
  dependencies.linkSite.mockResolvedValue({ label: "fixture", generation: 3 });
  dependencies.snapshot.mockResolvedValue(true);
  dependencies.draftLease.mockResolvedValue({
    status: "read",
    draftId,
    revision: 2,
    lease: null,
  });
  dependencies.draft.mockResolvedValue({ settings: {} });
  dependencies.reset.mockResolvedValue({ status: "decision-required" });
  dependencies.preview.mockResolvedValue({
    status: "preview-ready",
    token: "a".repeat(48),
  });
  dependencies.publish.mockImplementation(
    async (_manager, _siteId, input, ports) => {
      if (input.kind === "unpublish") {
        await ports.setOnline(false);
        return { status: "unpublished" };
      }
      expect(await ports.verify({ id: versionId })).toBe(true);
      if (ports.replaceDraft) return ports.replaceDraft({ id: versionId });
      await ports.setOnline(true);
      return { status: "published", versionId };
    },
  );
  try {
    const publish = { kind: "publish", versionId } as const;
    expect(
      await runtime.versionLifecycle(accountId, siteId, key, {
        action: "preview",
        versionId,
      }),
    ).toMatchObject({
      result: {
        status: "preview-ready",
        previewUrl: `http://pr-${"a".repeat(48)}.fixture.codomain.test`,
      },
    });
    dependencies.owner.mockResolvedValueOnce(false);
    expect(
      await runtime.updatePublication(accountId, siteId, key, publish),
    ).toMatchObject({ result: { status: "not-found" } });
    dependencies.linkSite.mockResolvedValueOnce(undefined);
    expect(
      await runtime.updatePublication(accountId, siteId, key, publish),
    ).toMatchObject({ result: { status: "not-found" } });
    expect(
      await runtime.updatePublication(accountId, siteId, key, publish),
    ).toMatchObject({ result: { status: "published" } });
    expect(dependencies.online).toHaveBeenCalledWith(
      manager,
      accountId,
      siteId,
      true,
    );
    const options = dependencies.mutation.mock.lastCall?.[6] as {
      authorize: (manager: object) => Promise<boolean>;
    };
    expect(await options.authorize(manager)).toBe(true);
    dependencies.activeSite.mockResolvedValueOnce(false);
    expect(await options.authorize(manager)).toBe(false);
    const replace = { ...publish, replacement: { draftId, revision: 2 } };
    expect(
      await runtime.updatePublication(accountId, siteId, key, replace),
    ).toMatchObject({ result: { status: "decision-required" } });
    expect(dependencies.storage).toHaveBeenCalledWith(
      manager,
      accountId,
      siteId,
    );
    expect(dependencies.reset).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({ snapshotId: draftId }),
      expect.objectContaining({ target: { kind: "version", versionId } }),
      3,
      expect.any(Date),
      expect.any(Object),
    );
    dependencies.draftLease.mockResolvedValueOnce({
      status: "read",
      draftId,
      revision: 3,
      lease: null,
    });
    expect(
      await runtime.updatePublication(accountId, siteId, key, replace),
    ).toMatchObject({ result: { status: "stale" } });
    dependencies.draftLease.mockResolvedValueOnce({
      status: "read",
      draftId,
      revision: 2,
      lease: {},
    });
    expect(
      await runtime.updatePublication(accountId, siteId, key, replace),
    ).toMatchObject({ result: { status: "busy" } });
    expect(
      await runtime.updatePublication(accountId, siteId, key, {
        kind: "unpublish",
      }),
    ).toMatchObject({ result: { status: "unpublished" } });
  } finally {
    await runtime.onApplicationShutdown();
  }
});

it("rejects malformed overrides before startup and releases dependencies if Redis cannot subscribe", async () => {
  expect(await createAccountRuntime({})).toBeNull();
  await expect(
    createAccountRuntime({
      ...env,
      CODOMAIN_MCP_ORIGIN: "http://localhost:8443",
    }),
  ).rejects.toThrow("Invalid MCP HTTPS origin.");
  await expect(
    createAccountRuntime({ ...env, CODOMAIN_TRUSTED_PROXY_IP: "proxy" }),
  ).rejects.toThrow("Invalid trusted Identity proxy");
  await expect(
    createAccountRuntime({ ...env, CODOMAIN_ACCOUNT_LINK_LIMITS: "{}" }),
  ).rejects.toThrow();
  expect(dependencies.initialized).not.toHaveBeenCalled();
  dependencies.subscribed.mockRejectedValueOnce(
    new Error("fixture subscription failed"),
  );
  await expect(createAccountRuntime(env)).rejects.toThrow(
    "fixture subscription failed",
  );
  expect(dependencies.disconnect).toHaveBeenCalledTimes(2);
  expect(dependencies.destroyed).toHaveBeenCalledOnce();
});

it("rejects unverified or raced-away sessions and aborts streams on account and subscriber revocation", async () => {
  const runtime = await createAccountRuntime(env);
  if (!runtime) throw new Error("Expected configured Identity.");
  const subscriber = dependencies.subscriber.instance;
  if (!subscriber) throw new Error("Expected a dedicated subscriber.");
  const verified = {
    verified: true,
    session: { accountId: "customer", expiresAt: Date.now() + 60_000 },
  };

  try {
    dependencies.accountRead.mockResolvedValueOnce({
      ...verified,
      verified: false,
    });
    expect(await runtime.events.authenticate(token)).toBeUndefined();
    dependencies.accountRead
      .mockResolvedValueOnce(verified)
      .mockResolvedValueOnce(undefined);
    expect(await runtime.events.authenticate(token)).toBeUndefined();
    dependencies.accountRead.mockResolvedValue(verified);
    const first = await runtime.events.authenticate(token);
    expect(first?.recipient).toBe("customer");
    expect(first?.revoked.aborted).toBe(false);
    const events: string[] = [];
    const stream = runtime.events
      .eventsFor("customer", undefined)
      .subscribe((event) => {
        if (
          event &&
          typeof event === "object" &&
          "kind" in event &&
          typeof event.kind === "string"
        )
          events.push(event.kind);
      });
    subscriber.emit("message", "operations:mcp-changed", "somebody-else");
    subscriber.emit("message", "operations:mcp-changed", "customer");
    expect(events).toEqual(["refresh", "jobs.changed"]);
    stream.unsubscribe();
    subscriber.emit("message", "identity:panel-revocations", "account:other");
    expect(first?.revoked.aborted).toBe(false);
    subscriber.emit(
      "message",
      "identity:panel-revocations",
      "account:customer",
    );
    expect(first?.revoked.aborted).toBe(true);
    const second = await runtime.events.authenticate(token);
    subscriber.emit("close");
    expect(second?.revoked.aborted).toBe(true);
    const duringShutdown = await runtime.events.authenticate(token);
    runtime.beforeApplicationShutdown();
    expect(duringShutdown?.revoked.aborted).toBe(true);
  } finally {
    await runtime.onApplicationShutdown();
  }
});

it("composes verified-owner site commands with stable receipt fingerprints and public response shapes", async () => {
  const runtime = await createAccountRuntime(env);
  if (!runtime) throw new Error("Expected configured runtime");
  const accountId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const deadline = new Date();
  dependencies.catalog.mockResolvedValue([
    {
      id: siteId,
      name: "Atlas",
      state: "trash",
      label: "atlas",
      trashExpiresAt: deadline,
    },
  ]);
  dependencies.mutation.mockImplementation(
    async (_database, _owner, _key, _hash, run, parse) => ({
      status: "result",
      result: parse(await run({})),
    }),
  );
  dependencies.address.mockResolvedValue({ status: "changed", label: "atlas" });
  dependencies.trash
    .mockResolvedValueOnce({ status: "trashed", expiresAt: deadline })
    .mockResolvedValueOnce({ status: "restored", label: "atlas" });
  dependencies.purge
    .mockResolvedValueOnce({ status: "deletion-pending" })
    .mockResolvedValueOnce({ status: "owner-ineligible" });
  dependencies.transaction.mockImplementation((run) => run({}));
  dependencies.generations.mockResolvedValue(new Map());
  dependencies.heads.mockResolvedValue(new Map());
  dependencies.traffic.mockResolvedValue(new Map());
  try {
    expect(await runtime.siteCatalog(accountId)).toEqual([
      {
        id: siteId,
        name: "Atlas",
        state: "trash",
        label: "atlas",
        hostname: "atlas.codomain.test",
        trashExpiresAt: deadline.toISOString(),
        liveVersion: null,
        previewVersion: null,
        traffic: null,
      },
    ]);
    expect(
      await runtime.changeSiteLifecycle(accountId, key, {
        action: "rename",
        siteId,
        label: "ATLAS",
      }),
    ).toMatchObject({ result: { hostname: "atlas.codomain.test" } });
    expect(
      await runtime.changeSiteLifecycle(accountId, key, {
        action: "trash",
        siteId,
      }),
    ).toMatchObject({ result: { expiresAt: deadline.toISOString() } });
    expect(
      await runtime.changeSiteLifecycle(accountId, key, {
        action: "restore",
        siteId,
      }),
    ).toMatchObject({ result: { status: "restored" } });
    const purge = { action: "purge", siteId, confirmation: "atlas" } as const;
    expect(
      await runtime.changeSiteLifecycle(accountId, key, purge),
    ).toMatchObject({ result: { status: "deletion-pending" } });
    await expect(
      runtime.changeSiteLifecycle(accountId, key, purge),
    ).rejects.toThrow("Unauthorized");
    expect(
      dependencies.mutation.mock.calls.map((call) => call[3]).at(-1),
    ).toEqual(dependencies.mutation.mock.calls.at(-2)?.[3]);
    expect(dependencies.purge).toHaveBeenCalledWith(
      { accountId, channel: "panel" },
      siteId,
      "atlas",
    );
  } finally {
    await runtime.onApplicationShutdown();
  }
});

it("lists each site's live and newest active preview version and monthly traffic in batched reads", async () => {
  const runtime = await createAccountRuntime(env);
  if (!runtime) throw new Error("Expected configured runtime");
  const accountId = crypto.randomUUID();
  const [online, trashed] = [crypto.randomUUID(), crypto.randomUUID()];
  const manager = {};
  dependencies.transaction.mockImplementation((run) => run(manager));
  dependencies.catalog.mockResolvedValue([
    {
      id: online,
      name: "Atlas",
      state: "online",
      label: "atlas",
      trashExpiresAt: null,
    },
    {
      id: trashed,
      name: "Old",
      state: "trash",
      label: "old",
      trashExpiresAt: new Date(0),
    },
  ]);
  dependencies.generations.mockResolvedValue(new Map([[online, 3]]));
  dependencies.heads.mockResolvedValue(
    new Map([[online, { live: 4, preview: 6 }]]),
  );
  dependencies.traffic.mockResolvedValue(
    new Map([[online, { month: "2027-03", usedBytes: "7", limitBytes: "10" }]]),
  );
  try {
    const catalog = await runtime.siteCatalog(accountId);
    expect(catalog).toMatchObject([
      {
        id: online,
        liveVersion: 4,
        previewVersion: 6,
        traffic: { month: "2027-03", usedBytes: "7", limitBytes: "10" },
      },
      { id: trashed, liveVersion: null, previewVersion: null, traffic: null },
    ]);
    expect(dependencies.catalog).toHaveBeenLastCalledWith(manager, accountId);
    expect(dependencies.generations).toHaveBeenLastCalledWith(
      manager,
      accountId,
    );
    expect(dependencies.heads).toHaveBeenLastCalledWith(manager, [
      { id: online, generation: 3 },
    ]);
    expect(dependencies.traffic).toHaveBeenLastCalledWith(
      manager,
      accountId,
      [online],
      expect.any(Date),
    );
  } finally {
    await runtime.onApplicationShutdown();
  }
});

it("reports account storage as used, available and total bytes and never available below zero", async () => {
  const runtime = await createAccountRuntime(env);
  if (!runtime) throw new Error("Expected configured runtime");
  const accountId = crypto.randomUUID();
  const manager = {};
  dependencies.transaction.mockImplementation((run) => run(manager));
  dependencies.storageLimits.mockResolvedValue({
    accountBytes: 1000,
    siteBytes: null,
  });
  try {
    dependencies.storageUsed.mockResolvedValueOnce(250);
    expect(await runtime.storageUse(accountId)).toEqual({
      usedBytes: "250",
      availableBytes: "750",
      totalBytes: "1000",
    });
    expect(dependencies.storageUsed).toHaveBeenLastCalledWith(
      manager,
      accountId,
      null,
    );
    expect(dependencies.storageLimits).toHaveBeenLastCalledWith(
      manager,
      accountId,
      null,
    );
    dependencies.storageUsed.mockResolvedValueOnce(0);
    expect(await runtime.storageUse(accountId)).toEqual({
      usedBytes: "0",
      availableBytes: "1000",
      totalBytes: "1000",
    });
    dependencies.storageUsed.mockResolvedValueOnce(1500);
    expect(await runtime.storageUse(accountId)).toEqual({
      usedBytes: "1500",
      availableBytes: "0",
      totalBytes: "1000",
    });
  } finally {
    await runtime.onApplicationShutdown();
  }
});
