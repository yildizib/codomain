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
  recordLinkRevocation: vi.fn(),
  drafts: { read: vi.fn(), acquire: vi.fn(), touch: vi.fn(), write: vi.fn() },
  lockStorage: vi.fn(),
  snapshot: vi.fn(),
  staticSnapshot: vi.fn(),
  seoVersion: vi.fn(),
  seoReport: vi.fn(),
  scheduleSeo: vi.fn(),
  publish: vi.fn(),
  preview: vi.fn(),
  online: vi.fn(),
  indexing: vi.fn(),
  activity: vi.fn(),
  verifySnapshot: vi.fn(),
  captureVersion: vi.fn(),
  revokePreview: vi.fn(),
  resetDraft: vi.fn(),
  listVersions: vi.fn(),
  publishingSite: vi.fn(),
  admit: vi.fn(),
  readUsage: vi.fn(),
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
  setOwnedSiteOnline: stubs.online,
  setSiteLiveIndexing: stubs.indexing,
}));
vi.mock("../modules/content/dist/composition.js", async (original) => ({
  ...(await original<typeof import("../modules/content/src/composition")>()),
  readSiteDraft: stubs.linkDraft,
  readDraftSnapshot: stubs.snapshot,
  readStaticSnapshot: stubs.staticSnapshot,
  verifySnapshotAvailability: stubs.verifySnapshot,
  PostgresDraftLeases: class {
    read = stubs.drafts.read;
    acquire = stubs.drafts.acquire;
    touch = stubs.drafts.touch;
    withDraftWrite = stubs.drafts.write;
  },
  PostgresUploadAdmission: class {
    admit = stubs.admit;
  },
  readContentLimit: async (
    _manager: unknown,
    _id: string,
    _resource: string,
    fallback: number,
  ) => fallback,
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
  readVersionLimit: async () => 12,
  readSeoVersion: stubs.seoVersion,
  readSeoReport: stubs.seoReport,
  scheduleSeoReport: stubs.scheduleSeo,
  changePublication: stubs.publish,
  issueVersionPreview: stubs.preview,
}));
vi.mock("../modules/usage/dist/composition.js", async (original) => ({
  ...(await original<typeof import("../modules/usage/src/composition")>()),
  lockStorageCapacity: stubs.lockStorage,
  readAuthorizedCustomerUsage: stubs.readUsage,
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
  recordSiteActivity: stubs.activity,
  recordSiteCreation: vi.fn(),
  recordSiteLinkRevocation: stubs.recordLinkRevocation,
}));
it("requires a still-active credential on every usage read and an owned site when selected", async () => {
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const siteId = crypto.randomUUID();
  const manager = {};
  const report = {
    refreshedAt: null,
    totals: { requests: "0", pageViews: "0", confirmedBytes: "0" },
    buckets: [],
    trafficNotices: [],
  };
  const call = createMcpSiteTools(
    { manager } as Parameters<typeof createMcpSiteTools>[0],
    { creation: vi.fn() },
    { suffix: "example.test", labels: new Set() },
    vi.fn(),
  );
  const filters = {
    period: "hour",
    from: "2027-03-01T00:00:00Z",
    until: "2027-03-02T00:00:00Z",
  };
  stubs.readUsage.mockImplementation(
    async (_manager, _accountId, _query, authorize) =>
      (await authorize(manager)) ? report : undefined,
  );
  stubs.authorize.mockResolvedValueOnce(false).mockResolvedValue(true);
  stubs.lockSite.mockResolvedValueOnce(false);
  expect(
    await call(actor, "usage_report", {
      ...filters,
      accountId: crypto.randomUUID(),
    }),
  ).toEqual({ status: "invalid-input" });
  expect(await call(actor, "usage_report", filters)).toEqual({
    status: "not-found",
  });
  expect(await call(actor, "usage_report", { ...filters, siteId })).toEqual({
    status: "not-found",
  });
  expect(await call(actor, "usage_report", filters)).toEqual(report);
  expect(stubs.lockSite).toHaveBeenCalledWith(manager, actor.accountId, siteId);
  expect(stubs.authorize).toHaveBeenCalledWith(manager, actor);
  expect(stubs.readUsage.mock.calls.map(([, accountId]) => accountId)).toEqual([
    actor.accountId,
    actor.accountId,
    actor.accountId,
  ]);
  vi.clearAllMocks();
});
it("reads and changes live indexing without selecting a different version", async () => {
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const siteId = crypto.randomUUID();
  const manager = {};
  const call = createMcpSiteTools(
    {
      manager,
      transaction: (run: (manager: object) => unknown) => run(manager),
    } as Parameters<typeof createMcpSiteTools>[0],
    { creation: vi.fn() },
    { suffix: "example.test", labels: new Set() },
    vi.fn(),
  );
  stubs.authorize.mockResolvedValue(true);
  stubs.lockLinkSite.mockResolvedValue({ liveIndexing: true });
  stubs.operation.mockImplementation(
    async (_actor, _key, _hash, _tool, execute) => ({
      status: "result",
      operation: { operationId: "fixture", result: await execute(manager) },
    }),
  );
  expect(await call(actor, "site_indexing", {})).toEqual({
    status: "invalid-input",
  });
  stubs.authorize.mockResolvedValueOnce(false);
  expect(await call(actor, "site_indexing", { siteId })).toEqual({
    status: "not-found",
  });
  expect(await call(actor, "site_indexing", { siteId })).toEqual({
    enabled: true,
  });
  expect(stubs.lockLinkSite).toHaveBeenLastCalledWith(
    manager,
    actor.accountId,
    siteId,
    "pessimistic_read",
  );
  expect(await call(actor, "site_indexing_set", {})).toEqual({
    status: "invalid-input",
  });
  const command = {
    siteId,
    enabled: false,
    idempotencyKey: crypto.randomUUID(),
  };
  stubs.authorize.mockResolvedValueOnce(false);
  expect(await call(actor, "site_indexing_set", command)).toMatchObject({
    result: { status: "not-found" },
  });
  stubs.lockLinkSite.mockResolvedValueOnce(undefined);
  expect(await call(actor, "site_indexing_set", command)).toMatchObject({
    result: { status: "not-found" },
  });
  expect(
    await call(actor, "site_indexing_set", { ...command, enabled: true }),
  ).toMatchObject({ result: { enabled: true } });
  expect(stubs.indexing).not.toHaveBeenCalled();
  expect(await call(actor, "site_indexing_set", command)).toMatchObject({
    result: { enabled: false },
  });
  expect(stubs.indexing).toHaveBeenCalledExactlyOnceWith(
    manager,
    actor.accountId,
    siteId,
    false,
  );
  expect(stubs.activity).toHaveBeenCalledExactlyOnceWith(
    manager,
    { accountId: actor.accountId, channel: "mcp" },
    siteId,
    expect.any(Date),
    "site.indexing-disabled",
  );
  vi.clearAllMocks();
});
it("commits direct capture before publication, checks the actor again and guards explicit rollback replacement", async () => {
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const siteId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const manager = {};
  const call = createMcpSiteTools(
    { manager } as Parameters<typeof createMcpSiteTools>[0],
    { creation: vi.fn() },
    { suffix: "example.test", labels: new Set() },
    vi.fn(),
  );
  const guard = {
    draftId: crypto.randomUUID(),
    revision: 1,
    leaseId: crypto.randomUUID(),
    workSessionId: crypto.randomUUID(),
  };
  const key = crypto.randomUUID();
  const captureOperation = crypto.randomUUID();
  const capture = { status: "captured", versionId };
  const operationKeys: string[] = [];
  stubs.operation.mockImplementation(
    async (_actor, requestKey, _hash, _tool, execute) => {
      operationKeys.push(requestKey);
      if (requestKey === key)
        return {
          status: "result",
          operation: { operationId: captureOperation, result: capture },
        };
      return {
        status: "result",
        operation: { operationId: "selection", result: await execute(manager) },
      };
    },
  );
  stubs.authorize.mockResolvedValue(true);
  stubs.lockSite.mockResolvedValue(true);
  stubs.publish.mockImplementation(async (_manager, _site, command, ports) => {
    if (command.kind === "unpublish") {
      await ports.setOnline(false);
      return { status: "unpublished" };
    }
    if (!(await ports.verify({ id: versionId })))
      return { status: "unavailable" };
    if (ports.replaceDraft) return ports.replaceDraft({ id: versionId });
    await ports.setOnline(true);
    return { status: "published", versionId };
  });
  stubs.verifySnapshot.mockResolvedValueOnce(false).mockResolvedValue(true);
  const direct = {
    siteId,
    ...guard,
    description: "Direct",
    idempotencyKey: key,
  };
  expect(await call(actor, "draft_publish", direct)).toMatchObject({
    result: { status: "unavailable" },
    capture: { operationId: captureOperation, result: capture },
  });
  expect(operationKeys).toEqual([key, captureOperation]);
  expect(stubs.online).not.toHaveBeenCalled();
  stubs.authorize.mockResolvedValueOnce(false);
  expect(await call(actor, "draft_publish", direct)).toMatchObject({
    result: { status: "not-found" },
  });
  const mutation = { siteId, idempotencyKey: crypto.randomUUID() };
  expect(
    await call(actor, "version_publish", { ...mutation, versionId }),
  ).toMatchObject({ result: { status: "published" } });
  expect(stubs.online).toHaveBeenLastCalledWith(
    manager,
    actor.accountId,
    siteId,
    true,
  );
  expect(await call(actor, "site_unpublish", mutation)).toMatchObject({
    result: { status: "unpublished" },
  });
  expect(stubs.online).toHaveBeenLastCalledWith(
    manager,
    actor.accountId,
    siteId,
    false,
  );
  stubs.drafts.write.mockImplementation(
    async (_site, _token, _guard, authorize, execute) =>
      (await authorize(manager))
        ? execute(manager, new Date())
        : { status: "not-found" },
  );
  stubs.lockLinkSite.mockResolvedValue({ label: "portfolio", generation: 1 });
  stubs.preview.mockResolvedValue({
    status: "preview-ready",
    token: "f".repeat(48),
  });
  expect(
    await call(actor, "preview_link_issue", { ...mutation, versionId }),
  ).toMatchObject({
    result: {
      status: "preview-ready",
      previewUrl: `http://pr-${"f".repeat(48)}.portfolio.example.test`,
    },
  });
  stubs.linkDraft.mockResolvedValue({ settings: {} });
  stubs.resetDraft.mockResolvedValue({ status: "decision-required" });
  expect(
    await call(actor, "version_publish", {
      ...mutation,
      versionId,
      replacement: guard,
    }),
  ).toMatchObject({
    result: { status: "decision-required" },
  });
  expect(stubs.resetDraft).toHaveBeenCalledWith(
    manager,
    expect.objectContaining({
      snapshotId: guard.draftId,
      revision: guard.revision,
    }),
    expect.objectContaining({ target: { kind: "version", versionId } }),
    1,
    expect.any(Date),
    expect.any(Object),
  );
  vi.clearAllMocks();
});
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
  expect(stubs.recordLinkRevocation).toHaveBeenCalledExactlyOnceWith(
    manager,
    actor.accountId,
    siteId,
    expect.any(Date),
  );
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
    undefined,
    12,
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
  expect(stubs.recordLinkRevocation).toHaveBeenLastCalledWith(
    manager,
    actor.accountId,
    siteId,
    expect.any(Date),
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
