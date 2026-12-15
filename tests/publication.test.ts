import { expect, it, vi } from "vitest";
import {
  changePublication,
  clearLiveSelection,
} from "../modules/publishing/src/infrastructure/change-publication";
import { verifySnapshotAvailability } from "../modules/content/src/infrastructure/draft-snapshot";
import { issueVersionPreview } from "../modules/publishing/src/infrastructure/site-version";

it("verifies the retained target before mutation and expires only its preview after switching live", async () => {
  const siteId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const previous = crypto.randomUUID();
  const version = { id, siteId };
  const versions = {
    findOneBy: vi.fn().mockResolvedValue(version),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const state = { siteId, lastVersionNumber: 9, liveVersionId: previous };
  const sites = {
    findOneBy: vi.fn().mockResolvedValue(state),
    upsert: vi.fn(),
    update: vi.fn(),
  };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "SiteVersion" ? versions : sites,
  } as unknown as Parameters<typeof changePublication>[0];
  const publish = { kind: "publish", versionId: id } as const;
  const ports = { verify: vi.fn().mockResolvedValue(true), setOnline: vi.fn() };
  versions.findOneBy.mockResolvedValueOnce(null);
  expect(await changePublication(manager, siteId, publish, ports)).toEqual({
    status: "not-found",
  });
  expect(ports.verify).not.toHaveBeenCalled();
  ports.verify.mockResolvedValueOnce(false);
  expect(await changePublication(manager, siteId, publish, ports)).toEqual({
    status: "unavailable",
  });
  const replaceDraft = vi
    .fn()
    .mockResolvedValueOnce({ status: "target-would-be-evicted" })
    .mockResolvedValueOnce({ status: "reset", draftId: "saved" });
  expect(
    await changePublication(manager, siteId, publish, {
      ...ports,
      replaceDraft,
    }),
  ).toEqual({
    status: "target-would-be-evicted",
  });
  expect(sites.upsert).not.toHaveBeenCalled();
  expect(versions.update).not.toHaveBeenCalled();
  expect(ports.setOnline).not.toHaveBeenCalled();
  expect(
    await changePublication(manager, siteId, publish, {
      ...ports,
      replaceDraft,
    }),
  ).toEqual({
    status: "published",
    versionId: id,
    replacement: { status: "reset", draftId: "saved" },
  });
  expect(versions.findOneBy).toHaveBeenCalledWith({
    id,
    siteId,
    trashExpiresAt: expect.objectContaining({ type: "isNull" }),
  });
  expect(ports.verify).toHaveBeenCalledWith(version);
  expect(sites.upsert).toHaveBeenCalledWith({ ...state, liveVersionId: id }, [
    "siteId",
  ]);
  expect(ports.setOnline).toHaveBeenCalledWith(true);
  expect(versions.update).toHaveBeenCalledExactlyOnceWith(
    { id, siteId, previewRevoked: false },
    { previewRevoked: true },
  );
  expect(
    await changePublication(manager, siteId, { kind: "unpublish" }, ports),
  ).toEqual({ status: "unpublished" });
  expect(ports.setOnline).toHaveBeenLastCalledWith(false);
  expect(sites.upsert).toHaveBeenLastCalledWith(
    { ...state, liveVersionId: null },
    ["siteId"],
  );
  expect(versions.update).toHaveBeenCalledTimes(1);
  await clearLiveSelection(manager, siteId);
  expect(sites.update).toHaveBeenCalledWith(
    { siteId },
    { liveVersionId: null },
  );
});

it("requires a root index and every distinct verified file under the owner's scope", async () => {
  const scope = {
    accountId: crypto.randomUUID(),
    siteId: crypto.randomUUID(),
    snapshotId: crypto.randomUUID(),
  };
  const files = {
    findBy: vi.fn().mockResolvedValue([
      { path: "index.html", blobId: "index" },
      { path: "copy/index.html", blobId: "index" },
      { path: "main.css", blobId: "css" },
    ]),
  };
  const blobs = {
    findBy: vi.fn().mockResolvedValue([
      { id: "index", sha256: "html", size: 23 },
      { id: "css", sha256: "style", size: 10 },
    ]),
  };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "FileReference" ? files : blobs,
  } as unknown as Parameters<typeof verifySnapshotAvailability>[0];
  const storage = { hasVerified: vi.fn().mockResolvedValue(true) };
  expect(await verifySnapshotAvailability(manager, scope, storage)).toBe(true);
  expect(files.findBy).toHaveBeenCalledWith(scope);
  expect(blobs.findBy).toHaveBeenCalledWith({
    accountId: scope.accountId,
    id: expect.objectContaining({ value: ["index", "css"] }),
  });
  expect(storage.hasVerified.mock.calls).toEqual([
    [scope.accountId, "html", 23],
    [scope.accountId, "style", 10],
  ]);
  storage.hasVerified.mockResolvedValueOnce(false);
  expect(await verifySnapshotAvailability(manager, scope, storage)).toBe(false);
  blobs.findBy.mockResolvedValueOnce([]);
  expect(await verifySnapshotAvailability(manager, scope, storage)).toBe(false);
  files.findBy.mockResolvedValueOnce([]);
  expect(await verifySnapshotAvailability(manager, scope, storage)).toBe(false);
});
it("rotates an expired preview token without altering version settings or reviving the old URL", async () => {
  const siteId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const previewToken = "f".repeat(48);
  const version = { previewToken, previewRevoked: true, previewGeneration: 4 };
  const versions = {
    findOneBy: vi.fn().mockResolvedValue(version),
    update: vi.fn(),
  };
  const sites = {
    findOneBy: vi.fn().mockResolvedValue({ liveVersionId: null }),
  };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "SiteVersion" ? versions : sites,
  } as unknown as Parameters<typeof issueVersionPreview>[0];
  versions.findOneBy.mockResolvedValueOnce(null);
  expect(await issueVersionPreview(manager, siteId, id, 4)).toEqual({
    status: "not-found",
  });
  sites.findOneBy.mockResolvedValueOnce({ liveVersionId: id });
  expect(await issueVersionPreview(manager, siteId, id, 4)).toEqual({
    status: "live-version",
  });
  const issued = await issueVersionPreview(manager, siteId, id, 4);
  expect(issued).toEqual({
    status: "preview-ready",
    token: expect.stringMatching(/^[a-f0-9]{48}$/),
  });
  if (issued.status !== "preview-ready") throw new Error("Expected preview.");
  expect(issued.token).not.toBe(previewToken);
  expect(versions.update).toHaveBeenCalledExactlyOnceWith(
    { id, siteId },
    {
      previewToken: issued.token,
      previewGeneration: 4,
      previewRevoked: false,
    },
  );
  versions.findOneBy.mockResolvedValueOnce({
    ...version,
    previewToken: issued.token,
    previewRevoked: false,
  });
  expect(await issueVersionPreview(manager, siteId, id, 4)).toEqual(issued);
});
