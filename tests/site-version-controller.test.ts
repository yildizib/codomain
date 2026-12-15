import { expect, it, vi } from "vitest";
import { SitesController } from "../apps/api/src/sites.controller";

const panel = vi.hoisted(() => ({ owner: vi.fn(), mutation: vi.fn() }));
vi.mock("../apps/api/src/verified-panel-owner.js", () => ({
  requireVerifiedPanelOwner: panel.owner,
  requireVerifiedPanelMutation: panel.mutation,
}));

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
