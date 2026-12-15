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
  snapshot: vi.fn(),
  draft: vi.fn(),
  draftLease: vi.fn(),
  publish: vi.fn(),
  preview: vi.fn(),
  reset: vi.fn(),
  storage: vi.fn(),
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
    }),
    runSiteMutation: (...args: unknown[]) => dependencies.mutation(...args),
  };
});
vi.mock("../modules/sites/dist/composition.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listOwnedSites: dependencies.catalog,
  lockOwnedActiveSite: dependencies.activeSite,
  lockDraftLinkSite: dependencies.linkSite,
  setOwnedSiteOnline: dependencies.online,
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
  readSiteDraft: dependencies.draft,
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
    resetDraftVersion: dependencies.reset,
  }),
);
vi.mock("../modules/usage/dist/composition.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  lockStorageCapacity: dependencies.storage,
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
  try {
    expect(await runtime.siteCatalog(accountId)).toEqual([
      {
        id: siteId,
        name: "Atlas",
        state: "trash",
        label: "atlas",
        hostname: "atlas.codomain.test",
        trashExpiresAt: deadline.toISOString(),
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
