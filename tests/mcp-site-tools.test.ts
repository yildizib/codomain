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
  lockSite: vi.fn(),
  lockLinkSite: vi.fn(),
  linkDraft: vi.fn(),
  issueLink: vi.fn(),
  revokeLink: vi.fn(),
  drafts: { read: vi.fn(), acquire: vi.fn(), touch: vi.fn(), write: vi.fn() },
  lockStorage: vi.fn(),
  snapshot: vi.fn(),
  staticSnapshot: vi.fn(),
  seoVersion: vi.fn(),
  seoReport: vi.fn(),
  scheduleSeo: vi.fn(),
  captureVersion: vi.fn(),
  revokePreview: vi.fn(),
  resetDraft: vi.fn(),
  listVersions: vi.fn(),
  publishingSite: vi.fn(),
  admit: vi.fn(),
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  createSiteCommands: () => ({
    allocation: { create: stubs.create },
    address: { execute: stubs.address },
    trash: { change: stubs.trash },
    hostname: (label: string) => `${label}.example.test`,
  }),
  listOwnedSites: stubs.discover,
  lockOwnedActiveSite: stubs.lockSite,
  lockDraftLinkSite: stubs.lockLinkSite,
}));
vi.mock("../modules/content/dist/composition.js", async (original) => ({
  ...(await original<typeof import("../modules/content/src/composition")>()),
  readSiteDraft: stubs.linkDraft,
  readDraftSnapshot: stubs.snapshot,
  readStaticSnapshot: stubs.staticSnapshot,
  PostgresDraftLeases: class {
    read = stubs.drafts.read;
    acquire = stubs.drafts.acquire;
    touch = stubs.drafts.touch;
    withDraftWrite = stubs.drafts.write;
  },
  PostgresUploadAdmission: class {
    admit = stubs.admit;
  },
}));
vi.mock("../modules/publishing/dist/composition.js", async (original) => ({
  ...(await original<typeof import("../modules/publishing/src/composition")>()),
  ensureDraftLink: stubs.issueLink,
  revokeDraftLink: stubs.revokeLink,
  captureSiteVersion: stubs.captureVersion,
  revokePreview: stubs.revokePreview,
  resetDraftVersion: stubs.resetDraft,
  listSiteVersions: stubs.listVersions,
  readPublishingSite: stubs.publishingSite,
  readSeoVersion: stubs.seoVersion,
  readSeoReport: stubs.seoReport,
  scheduleSeoReport: stubs.scheduleSeo,
}));
vi.mock("../modules/usage/dist/composition.js", async (original) => ({
  ...(await original<typeof import("../modules/usage/src/composition")>()),
  lockStorageCapacity: stubs.lockStorage,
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
it("checks both retained versions before reporting or replaying SEO work", async () => {
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const siteId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const baselineVersionId = crypto.randomUUID();
  const manager = {};
  const call = createMcpSiteTools(
    {
      manager,
      transaction: (execute: (value: object) => unknown) => execute(manager),
    } as Parameters<typeof createMcpSiteTools>[0],
    { creation: vi.fn() },
    { suffix: "example.test", labels: new Set() },
    vi.fn(),
  );
  stubs.authorize.mockResolvedValue(true);
  stubs.lockSite.mockResolvedValue(true);
  stubs.seoVersion.mockResolvedValue({ siteId });
  const report = {
    rubric: 1,
    discoverySource: "discovered",
    score: 60,
    earned: 60,
    available: 100,
    unevaluatedRoutes: [],
    pages: [
      {
        path: "/",
        score: 60,
        earned: 60,
        available: 100,
        findings: [
          {
            code: "title",
            outcome: "high",
            criterion: "metadata",
            pointsAtStake: 20,
          },
        ],
      },
    ],
  };
  stubs.seoReport.mockResolvedValue({
    status: "completed",
    report,
    analyzedAt: new Date(),
  });
  const input = { siteId, versionId, baselineVersionId, language: "tr" };
  expect(await call(actor, "seo_report", {})).toEqual({
    status: "invalid-input",
  });
  stubs.seoVersion.mockResolvedValueOnce(null);
  expect(await call(actor, "seo_report", input)).toEqual({
    status: "not-found",
  });
  stubs.seoVersion
    .mockResolvedValueOnce({ siteId })
    .mockResolvedValueOnce({ siteId: crypto.randomUUID() });
  expect(await call(actor, "seo_report", input)).toEqual({
    status: "not-found",
  });
  const result = await call(actor, "seo_report", input);
  expect(result).toMatchObject({ comparison: { overall: 0 } });
  expect(JSON.stringify(result)).toContain("Açıklayıcı bir başlık ekleyin");
  const queue = { siteId, versionId, idempotencyKey: crypto.randomUUID() };
  expect(await call(actor, "seo_analyze", {})).toEqual({
    status: "invalid-input",
  });
  stubs.operation.mockImplementationOnce(
    async (_actor, _key, _hash, _tool, execute) => ({
      status: "result",
      operation: { operationId: "receipt", result: await execute(manager) },
    }),
  );
  expect(await call(actor, "seo_analyze", queue)).toMatchObject({
    result: { status: "queued" },
  });
  expect(stubs.scheduleSeo).toHaveBeenCalledWith(
    manager,
    versionId,
    expect.any(Date),
    true,
  );
  stubs.operation.mockImplementationOnce(
    async (_actor, _key, _hash, _tool, _execute, authorize) =>
      (await authorize(manager))
        ? { status: "unexpected" }
        : { status: "not-found" },
  );
  stubs.seoVersion.mockResolvedValueOnce(null);
  expect(await call(actor, "seo_analyze", queue)).toEqual({
    status: "not-found",
  });
});

it("binds draft and upload tools to the verified token and rechecks site ownership when replaying a receipt", async () => {
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const siteId = crypto.randomUUID();
  const observed = { draftId: crypto.randomUUID(), revision: 0 };
  const guard = {
    ...observed,
    leaseId: crypto.randomUUID(),
    workSessionId: crypto.randomUUID(),
  };
  const key = crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const manager = {};
  const notify = vi.fn();
  const call = createMcpSiteTools(
    { manager } as Parameters<typeof createMcpSiteTools>[0],
    { creation: vi.fn() },
    { suffix: "example.test", labels: new Set() },
    notify,
  );
  stubs.authorize.mockResolvedValue(true);
  stubs.lockSite.mockResolvedValue(true);
  stubs.drafts.read.mockResolvedValue({ status: "read", ...observed });
  stubs.drafts.acquire.mockResolvedValue({ status: "acquired", ...guard });
  stubs.drafts.touch.mockResolvedValue({ status: "renewed" });
  stubs.admit
    .mockResolvedValueOnce({ status: "admitted" })
    .mockResolvedValueOnce({
      status: "upload-limit",
      retryAfter: 20,
    });
  stubs.operation.mockImplementation(
    async (_actor, _key, _hash, _tool, execute, authorize) =>
      (await authorize(manager))
        ? {
            status: "result",
            operation: { operationId, result: await execute(manager) },
          }
        : { status: "not-found" },
  );
  expect(await call(actor, "draft_read", { siteId, owner: "forged" })).toEqual({
    status: "invalid-input",
  });
  expect(await call(actor, "draft_read", { siteId })).toEqual({
    status: "read",
    ...observed,
  });
  expect(await call(actor, "draft_read", { siteId, guard })).toEqual({
    status: "renewed",
  });
  expect(stubs.drafts.touch).toHaveBeenLastCalledWith(
    siteId,
    actor.tokenId,
    guard,
    "read",
    expect.any(Function),
  );
  expect(
    await call(actor, "draft_lease_acquire", { siteId, ...observed }),
  ).toEqual({ status: "invalid-input" });
  expect(
    await call(actor, "draft_lease_acquire", {
      siteId,
      ...observed,
      idempotencyKey: key,
    }),
  ).toEqual({ operationId, result: { status: "acquired", ...guard } });
  expect(stubs.operation).toHaveBeenLastCalledWith(
    actor,
    key,
    expect.stringMatching(/^[a-f0-9]{64}$/),
    "draft_lease_acquire",
    expect.any(Function),
    expect.any(Function),
    undefined,
  );
  expect(stubs.authorize).toHaveBeenLastCalledWith(manager, actor);
  expect(stubs.lockSite).toHaveBeenLastCalledWith(
    manager,
    actor.accountId,
    siteId,
  );
  expect(
    await call(actor, "draft_lease_heartbeat", {
      siteId,
      ...guard,
      idempotencyKey: key,
    }),
  ).toEqual({ operationId, result: { status: "renewed" } });
  expect(stubs.drafts.touch).toHaveBeenLastCalledWith(
    siteId,
    actor.tokenId,
    expect.objectContaining(guard),
    "heartbeat",
    expect.any(Function),
  );
  const files = [{ path: "index.html", size: 10, sha256: "a".repeat(64) }];
  const upload = { siteId, ...guard, idempotencyKey: key, files };
  expect(
    await call(actor, "upload_preflight", { ...upload, files: "invalid" }),
  ).toEqual({
    status: "invalid-input",
  });
  expect(await call(actor, "upload_preflight", upload)).toEqual({
    operationId,
    result: { status: "admitted" },
  });
  expect(stubs.admit).toHaveBeenLastCalledWith(actor, siteId, guard, files);
  await expect(call(actor, "upload_preflight", upload)).rejects.toMatchObject({
    retryAfter: 20,
    remaining: 0,
  });
  stubs.lockSite.mockResolvedValue(false);
  expect(
    await call(actor, "draft_lease_release", {
      siteId,
      ...guard,
      idempotencyKey: key,
    }),
  ).toEqual({ status: "not-found" });
});

it("shares only an eligible clean draft and rechecks ownership before replaying or revoking a link", async () => {
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const siteId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const token = "e".repeat(48);
  const manager = {};
  const command = { siteId, idempotencyKey: key };
  const call = createMcpSiteTools(
    { manager } as Parameters<typeof createMcpSiteTools>[0],
    { creation: vi.fn() },
    { suffix: "example.test", labels: new Set() },
    vi.fn(),
  );
  stubs.operation.mockImplementation(
    async (_actor, _key, _hash, _tool, execute, authorize) =>
      (await authorize(manager))
        ? {
            status: "result",
            operation: { operationId, result: await execute(manager) },
          }
        : { status: "not-found" },
  );
  stubs.authorize.mockResolvedValue(true);
  stubs.lockSite.mockResolvedValue(true);
  stubs.lockLinkSite.mockResolvedValue({ label: "portfolio", generation: 2 });
  stubs.linkDraft.mockResolvedValueOnce({ id: draftId, revision: 0 });
  stubs.linkDraft.mockResolvedValue({ id: draftId, revision: 1 });
  stubs.issueLink.mockResolvedValue(token);
  stubs.revokeLink.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

  expect(await call(actor, "draft_share", { siteId })).toEqual({
    status: "invalid-input",
  });
  expect(await call(actor, "draft_share", command)).toMatchObject({
    result: { status: "no-link" },
  });
  expect(await call(actor, "draft_share", command)).toMatchObject({
    operationId,
    result: {
      status: "shared",
      draftUrl: `http://draft-${token}.portfolio.example.test`,
    },
  });
  expect(stubs.issueLink).toHaveBeenCalledExactlyOnceWith(
    manager,
    siteId,
    draftId,
    2,
  );
  stubs.lockSite.mockResolvedValueOnce(false);
  expect(await call(actor, "draft_share", command)).toEqual({
    status: "not-found",
  });
  expect(stubs.lockSite).toHaveBeenLastCalledWith(
    manager,
    actor.accountId,
    siteId,
    "pessimistic_write",
  );
  stubs.authorize.mockResolvedValueOnce(false);
  expect(await call(actor, "draft_link_revoke", command)).toEqual({
    status: "not-found",
  });
  expect(await call(actor, "draft_link_revoke", command)).toMatchObject({
    result: { status: "revoked" },
  });
  expect(await call(actor, "draft_link_revoke", command)).toMatchObject({
    result: { status: "no-link" },
  });
});

it("captures a guarded clean draft atomically and reuses a revoked version without resurrecting its preview", async () => {
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const siteId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const newDraftId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const manager = {};
  const call = createMcpSiteTools(
    {
      manager,
      transaction: (execute: (value: object) => unknown) => execute(manager),
    } as Parameters<typeof createMcpSiteTools>[0],
    { creation: vi.fn() },
    { suffix: "example.test", labels: new Set() },
    vi.fn(),
  );
  const command = {
    siteId,
    draftId,
    revision: 2,
    leaseId: crypto.randomUUID(),
    workSessionId: crypto.randomUUID(),
    idempotencyKey: crypto.randomUUID(),
    description: "  First version  ",
  };
  const promote = vi.fn().mockResolvedValue(newDraftId);
  const now = new Date();
  const token = "c".repeat(48);
  stubs.authorize.mockResolvedValue(true);
  stubs.lockSite.mockResolvedValue(true);
  stubs.listVersions.mockResolvedValue([
    {
      id: versionId,
      number: 1,
      description: "Retained",
      createdAt: now,
      trashExpiresAt: null,
    },
    {
      id: crypto.randomUUID(),
      number: 2,
      description: "Trashed",
      createdAt: now,
      trashExpiresAt: now,
    },
  ]);
  stubs.publishingSite.mockResolvedValue({ liveVersionId: versionId });
  expect(await call(actor, "versions_list", {})).toEqual({
    status: "invalid-input",
  });
  stubs.lockSite.mockResolvedValueOnce(false);
  expect(await call(actor, "versions_list", { siteId })).toEqual({
    status: "not-found",
  });
  expect(await call(actor, "versions_list", { siteId })).toEqual({
    versions: [
      {
        versionId,
        number: 1,
        description: "Retained",
        createdAt: now.toISOString(),
        live: true,
      },
    ],
  });
  stubs.lockLinkSite.mockResolvedValue({ label: "portfolio", generation: 1 });
  stubs.linkDraft.mockResolvedValue({
    id: draftId,
    revision: 2,
    settings: { spa: true },
  });
  stubs.operation.mockImplementation(
    async (_actor, _key, _hash, _tool, execute) => ({
      status: "result",
      operation: { operationId: "receipt", result: await execute(manager) },
    }),
  );
  stubs.drafts.write.mockImplementation(
    async (_site, _token, _guard, authorize, execute) =>
      (await authorize(manager))
        ? execute(manager, now)
        : { status: "not-found" },
  );
  stubs.snapshot
    .mockResolvedValueOnce(undefined)
    .mockResolvedValue({ fingerprint: "a".repeat(64), promote });
  stubs.staticSnapshot.mockResolvedValue({ files: [], read: vi.fn() });
  stubs.captureVersion
    .mockImplementationOnce(async (_manager, _input, rotate) => {
      await rotate(versionId);
      return {
        status: "captured",
        version: {
          id: versionId,
          number: 1,
          previewToken: token,
          previewGeneration: 1,
        },
      };
    })
    .mockResolvedValueOnce({
      status: "reused",
      version: {
        id: versionId,
        number: 1,
        previewToken: token,
        previewGeneration: 1,
        previewRevoked: true,
      },
    });
  expect(
    await call(actor, "version_capture", { ...command, description: "" }),
  ).toEqual({ status: "invalid-input" });
  expect(await call(actor, "version_capture", command)).toMatchObject({
    result: { status: "missing-index" },
  });
  expect(await call(actor, "version_capture", command)).toMatchObject({
    result: {
      status: "captured",
      versionId,
      draftId: newDraftId,
      previewUrl: `http://pr-${token}.portfolio.example.test`,
    },
  });
  expect(stubs.captureVersion).toHaveBeenLastCalledWith(
    manager,
    expect.objectContaining({
      description: "First version",
      settings: { spa: true, redirects: [], sitemapRoutes: [] },
    }),
    expect.any(Function),
  );
  expect(promote).toHaveBeenCalledExactlyOnceWith(versionId, now);
  expect(stubs.revokeLink).toHaveBeenLastCalledWith(manager, siteId);
  expect(await call(actor, "version_capture", command)).toMatchObject({
    result: { status: "reused", versionId, draftId, previewUrl: null },
  });
  expect(promote).toHaveBeenCalledTimes(1);
  stubs.revokePreview.mockResolvedValue(true);
  expect(
    await call(actor, "preview_link_revoke", {
      siteId,
      versionId,
      idempotencyKey: crypto.randomUUID(),
    }),
  ).toMatchObject({
    result: { status: "revoked" },
  });
  expect(stubs.revokePreview).toHaveBeenLastCalledWith(
    manager,
    siteId,
    versionId,
  );
  const resetRequest = {
    siteId,
    draftId,
    revision: command.revision,
    leaseId: command.leaseId,
    workSessionId: command.workSessionId,
    idempotencyKey: crypto.randomUUID(),
    target: { kind: "version", versionId },
  };
  stubs.resetDraft
    .mockResolvedValueOnce({ status: "decision-required" })
    .mockResolvedValueOnce({ status: "reset", draftId: newDraftId });
  expect(
    await call(actor, "draft_reset", {
      ...resetRequest,
      target: { kind: "version" },
    }),
  ).toEqual({ status: "invalid-input" });
  stubs.authorize.mockResolvedValueOnce(false);
  expect(await call(actor, "draft_reset", resetRequest)).toMatchObject({
    result: { status: "not-found" },
  });
  expect(await call(actor, "draft_reset", resetRequest)).toMatchObject({
    result: { status: "decision-required" },
  });
  expect(
    await call(actor, "draft_reset", {
      ...resetRequest,
      decision: { action: "discard" },
    }),
  ).toMatchObject({
    result: { status: "reset", draftId: newDraftId },
  });
  expect(stubs.resetDraft).toHaveBeenLastCalledWith(
    manager,
    expect.objectContaining({
      accountId: actor.accountId,
      siteId,
      snapshotId: draftId,
      revision: 2,
    }),
    expect.objectContaining({ decision: { action: "discard" } }),
    1,
    now,
    expect.any(Object),
  );
});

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
