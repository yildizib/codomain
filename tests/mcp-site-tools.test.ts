import { expect, it, vi } from "vitest";
import {
  createMcpSiteTools,
  McpRateLimited,
} from "../apps/mcp/src/mcp-site-tools";

const stubs = vi.hoisted(() => ({
  create: vi.fn(),
  address: vi.fn(),
  trash: vi.fn(),
  discover: vi.fn(),
  authorize: vi.fn(),
  operation: vi.fn(),
  cancel: vi.fn(),
  read: vi.fn(),
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  createSiteCommands: () => ({
    allocation: { create: stubs.create },
    address: { execute: stubs.address },
    trash: { change: stubs.trash },
    hostname: (label: string) => `${label}.example.test`,
  }),
  listOwnedSites: stubs.discover,
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  lockActiveMcpCredential: stubs.authorize,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  PostgresMcpOperations: class {
    run = stubs.operation;
    cancel = stubs.cancel;
    read = stubs.read;
  },
  recordSiteActivity: vi.fn(),
  recordSiteCreation: vi.fn(),
}));

it("scopes discovery, writes and status to the authenticated actor and never exposes Dashboard-only actions", async () => {
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const id = crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const create = { name: "Atlas", label: "atlas", idempotencyKey: key };
  const manager = {};
  const database = {
    manager,
    transaction: (callback: (value: object) => unknown) => callback(manager),
  };
  const creation = vi.fn().mockResolvedValue({ allowed: true, remaining: 9 });
  const notify = vi.fn();
  const call = createMcpSiteTools(
    database as Parameters<typeof createMcpSiteTools>[0],
    { creation },
    { suffix: "example.test", labels: new Set() },
    notify,
  );
  stubs.authorize.mockResolvedValue(true);
  stubs.discover.mockResolvedValue([
    { id, label: "atlas", name: "Atlas", state: "offline" },
  ]);
  stubs.operation.mockImplementation(
    async (_actor, _key, _hash, _tool, execute) => ({
      status: "result",
      operation: {
        operationId,
        status: "completed",
        result: await execute(manager),
      },
    }),
  );
  stubs.create.mockResolvedValue({
    status: "created",
    label: "atlas",
    siteId: id,
  });
  stubs.address.mockResolvedValue({ status: "changed", label: "new-atlas" });
  stubs.trash.mockResolvedValue({ status: "trashed", expiresAt: new Date() });
  stubs.read.mockResolvedValue({ status: "running", progress: 30 });
  stubs.cancel.mockResolvedValue({ status: "cancelled" });

  expect(await call(actor, "sites_list", { name: "Atlas" })).toEqual({
    sites: [
      {
        siteId: id,
        name: "Atlas",
        state: "offline",
        hostname: "atlas.example.test",
      },
    ],
  });
  expect(stubs.discover).toHaveBeenCalledWith(manager, actor.accountId, {
    name: "Atlas",
  });
  stubs.authorize.mockResolvedValueOnce(false);
  expect(await call(actor, "sites_list", {})).toEqual({ status: "not-found" });
  expect(await call(actor, "sites_list", { owner: "forged" })).toEqual({
    status: "invalid-input",
  });
  expect(await call(actor, "site_create", create)).toMatchObject({
    operationId,
    result: { siteId: id, hostname: "atlas.example.test" },
  });
  expect(stubs.create).toHaveBeenCalledWith(
    { accountId: actor.accountId, channel: "mcp" },
    { name: "Atlas", label: "atlas" },
  );
  expect(notify).toHaveBeenCalledWith(actor.accountId);
  expect(
    await call(actor, "site_rename", {
      siteId: id,
      idempotencyKey: key,
      label: "new-atlas",
    }),
  ).toMatchObject({ result: { hostname: "new-atlas.example.test" } });
  expect(
    await call(actor, "site_trash", { siteId: id, idempotencyKey: key }),
  ).toMatchObject({ result: { status: "trashed" } });
  for (const name of [
    "site_create",
    "site_rename",
    "site_trash",
    "operation_status",
    "operation_cancel",
  ])
    expect(await call(actor, name, {})).toEqual({ status: "invalid-input" });
  for (const name of ["site_restore", "site_purge"])
    expect(await call(actor, name, { siteId: id })).toEqual({
      status: "not-found",
    });
  expect(await call(actor, "operation_status", { operationId })).toEqual({
    status: "running",
    progress: 30,
  });
  expect(stubs.read).toHaveBeenCalledWith(actor, operationId);
  expect(await call(actor, "operation_cancel", { operationId })).toEqual({
    status: "cancelled",
  });
  expect(stubs.cancel).toHaveBeenCalledWith(
    actor,
    operationId,
    expect.any(Function),
  );
  creation.mockResolvedValueOnce({
    allowed: false,
    remaining: 0,
    retryAfter: 300,
  });
  await expect(call(actor, "site_create", create)).rejects.toBeInstanceOf(
    McpRateLimited,
  );
  stubs.create.mockResolvedValueOnce({ status: "owner-ineligible" });
  expect(await call(actor, "site_create", create)).toEqual({
    status: "not-found",
  });
  stubs.operation.mockResolvedValueOnce({ status: "conflict" });
  expect(await call(actor, "site_create", create)).toEqual({
    status: "conflict",
  });
});
