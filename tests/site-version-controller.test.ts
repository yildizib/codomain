import { expect, it, vi } from "vitest";
import { SitesController } from "../apps/api/src/sites.controller";

const panel = vi.hoisted(() => ({ owner: vi.fn(), mutation: vi.fn() }));
vi.mock("../apps/api/src/verified-panel-owner.js", () => ({
  requireVerifiedPanelOwner: panel.owner,
  requireVerifiedPanelMutation: panel.mutation,
}));
it("uses the verified panel owner for account and site usage and rejects injected scope", async () => {
  const owner = { id: crypto.randomUUID() };
  const siteId = crypto.randomUUID();
  const report = {
    refreshedAt: null,
    totals: { requests: "0", pageViews: "0", confirmedBytes: "0" },
    buckets: [],
    trafficNotices: [],
  };
  const runtime = {
    usageReport: vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue(report),
  };
  panel.owner.mockResolvedValue({ runtime, owner });
  const controller = new SitesController(
    runtime as unknown as ConstructorParameters<typeof SitesController>[0],
  );
  const request = {} as Parameters<SitesController["usageReport"]>[1];
  const filters = {
    period: "day",
    from: "2027-03-01T00:00:00Z",
    until: "2027-03-02T00:00:00Z",
  };
  await expect(
    controller.usageReport(
      { ...filters, accountId: crypto.randomUUID() },
      request,
    ),
  ).rejects.toMatchObject({ status: 400 });
  expect(runtime.usageReport).not.toHaveBeenCalled();
  await expect(
    controller.usageReport({ ...filters, siteId, surface: "preview" }, request),
  ).rejects.toMatchObject({ status: 404 });
  await expect(controller.usageReport(filters, request)).resolves.toEqual(
    report,
  );
  expect(runtime.usageReport.mock.calls).toEqual([
    [owner.id, { ...filters, siteId, surface: "preview" }],
    [owner.id, filters],
  ]);
});
it("exposes no-store indexing only through verified owner reads and mutations", async () => {
  const owner = { id: crypto.randomUUID() };
  const siteId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const request = {} as Parameters<SitesController["indexing"]>[0];
  const runtime = {
    readSiteIndexing: vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue({ enabled: true }),
    updateSiteIndexing: vi
      .fn()
      .mockResolvedValueOnce({ status: "conflict" })
      .mockResolvedValueOnce({
        status: "result",
        result: { status: "not-found" },
      })
      .mockResolvedValue({ status: "result", result: { enabled: false } }),
  };
  panel.owner.mockResolvedValue({ runtime, owner });
  panel.mutation.mockResolvedValue({ runtime, owner, key });
  const controller = new SitesController(
    runtime as unknown as ConstructorParameters<typeof SitesController>[0],
  );
  await expect(controller.indexing(request, "bad")).rejects.toMatchObject({
    status: 400,
  });
  await expect(controller.indexing(request, siteId)).rejects.toMatchObject({
    status: 404,
  });
  await expect(controller.indexing(request, siteId)).resolves.toEqual({
    enabled: true,
  });
  await expect(
    controller.changeIndexing(request, siteId, {}),
  ).rejects.toMatchObject({ status: 400 });
  const body = { enabled: false };
  await expect(
    controller.changeIndexing(request, siteId, body),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    controller.changeIndexing(request, siteId, body),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    controller.changeIndexing(request, siteId, body),
  ).resolves.toEqual(body);
  expect(runtime.updateSiteIndexing).toHaveBeenLastCalledWith(
    owner.id,
    siteId,
    key,
    false,
  );
});
it("validates and forwards a publication request through the verified owner mutation boundary", async () => {
  const owner = { id: crypto.randomUUID() };
  const siteId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const request = {} as Parameters<SitesController["publication"]>[0];
  const result = { status: "published", versionId };
  const runtime = {
    updatePublication: vi
      .fn()
      .mockResolvedValueOnce({ status: "conflict" })
      .mockResolvedValueOnce({
        status: "result",
        result: { status: "not-found" },
      })
      .mockResolvedValue({ status: "result", result }),
  };
  panel.mutation.mockResolvedValue({ runtime, owner, key });
  const controller = new SitesController(
    runtime as unknown as ConstructorParameters<typeof SitesController>[0],
  );
  await expect(
    controller.publication(request, siteId, { kind: "publish" }),
  ).rejects.toMatchObject({ status: 400 });
  const body = { kind: "publish", versionId };
  await expect(
    controller.publication(request, siteId, body),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    controller.publication(request, siteId, body),
  ).rejects.toMatchObject({ status: 404 });
  await expect(controller.publication(request, siteId, body)).resolves.toEqual(
    result,
  );
  expect(runtime.updatePublication).toHaveBeenLastCalledWith(
    owner.id,
    siteId,
    key,
    body,
  );
});
it("requires an owned version and an idempotency key for the SEO endpoints", async () => {
  const owner = { id: crypto.randomUUID() };
  const siteId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const request = {} as Parameters<SitesController["seoReport"]>[0];
  const report = { status: "pending", analyzedAt: null, report: null };
  const runtime = {
    siteSeoReport: vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue(report),
    analyzeSiteSeo: vi
      .fn()
      .mockResolvedValueOnce({ status: "conflict" })
      .mockResolvedValueOnce({
        status: "result",
        result: { status: "not-found" },
      })
      .mockResolvedValue({ status: "result", result: { status: "queued" } }),
  };
  panel.owner.mockResolvedValue({ runtime, owner });
  panel.mutation.mockResolvedValue({ runtime, owner, key });
  const controller = new SitesController(
    runtime as unknown as ConstructorParameters<typeof SitesController>[0],
  );
  await expect(
    controller.seoReport(request, siteId, "bad"),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    controller.seoReport(request, siteId, versionId),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    controller.seoReport(request, siteId, versionId),
  ).resolves.toEqual(report);
  expect(runtime.siteSeoReport).toHaveBeenCalledWith(
    owner.id,
    siteId,
    versionId,
  );
  const queue = { action: "analyze" };
  await expect(
    controller.analyzeSeo(request, siteId, versionId, {}),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    controller.analyzeSeo(request, siteId, versionId, queue),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    controller.analyzeSeo(request, siteId, versionId, queue),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    controller.analyzeSeo(request, siteId, versionId, queue),
  ).resolves.toEqual({ status: "queued" });
  expect(runtime.analyzeSiteSeo).toHaveBeenCalledWith(
    owner.id,
    siteId,
    versionId,
    key,
  );
});

it("validates version and reset requests and returns explicit owner-scoped statuses", async () => {
  const owner = { id: crypto.randomUUID() };
  const siteId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const request = {} as Parameters<SitesController["versions"]>[0];
  const runtime = {
    siteVersions: vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue([]),
    versionLifecycle: vi
      .fn()
      .mockResolvedValueOnce({ status: "conflict" })
      .mockResolvedValueOnce({
        status: "result",
        result: { status: "not-found" },
      })
      .mockResolvedValueOnce({
        status: "result",
        result: { status: "trashed" },
      }),
    resetDraft: vi
      .fn()
      .mockResolvedValueOnce({ status: "conflict" })
      .mockResolvedValueOnce({
        status: "result",
        result: { status: "not-found" },
      })
      .mockResolvedValueOnce({
        status: "result",
        result: { status: "decision-required" },
      }),
  };
  panel.owner.mockResolvedValue({ runtime, owner });
  panel.mutation.mockResolvedValue({ runtime, owner, key });
  const controller = new SitesController(
    runtime as unknown as ConstructorParameters<typeof SitesController>[0],
  );

  await expect(controller.versions(request, "invalid")).rejects.toMatchObject({
    status: 400,
  });
  await expect(controller.versions(request, siteId)).rejects.toMatchObject({
    status: 404,
  });
  await expect(controller.versions(request, siteId)).resolves.toEqual([]);
  expect(runtime.siteVersions).toHaveBeenLastCalledWith(owner.id, siteId);
  const trash = { action: "trash", versionId, confirmed: true };
  await expect(
    controller.changeVersion(request, siteId, { ...trash, confirmed: false }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    controller.changeVersion(request, siteId, {
      action: "purge",
      versionIds: [versionId, versionId],
      confirmed: true,
    }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    controller.changeVersion(request, siteId, trash),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    controller.changeVersion(request, siteId, trash),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    controller.changeVersion(request, siteId, trash),
  ).resolves.toEqual({ status: "trashed" });
  expect(runtime.versionLifecycle).toHaveBeenLastCalledWith(
    owner.id,
    siteId,
    key,
    trash,
  );
  const reset = {
    draftId: crypto.randomUUID(),
    revision: 3,
    target: { kind: "latest" },
  };
  await expect(
    controller.resetDraft(request, siteId, { ...reset, revision: -1 }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    controller.resetDraft(request, siteId, reset),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    controller.resetDraft(request, siteId, reset),
  ).rejects.toMatchObject({ status: 404 });
  await expect(controller.resetDraft(request, siteId, reset)).resolves.toEqual({
    status: "decision-required",
  });
  expect(runtime.resetDraft).toHaveBeenLastCalledWith(
    owner.id,
    siteId,
    key,
    reset,
  );
});
