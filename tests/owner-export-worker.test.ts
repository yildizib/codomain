import { Readable } from "node:stream";
import { expect, it, vi } from "vitest";
import { prepareOwnerArchive } from "../apps/worker/src/owner-export";

const services = vi.hoisted(() => ({
  account: vi.fn(),
  cases: vi.fn(),
  files: vi.fn(),
  draft: vi.fn(),
  versions: vi.fn(),
  usage: vi.fn(),
  activity: vi.fn(),
  request: vi.fn(),
  fail: vi.fn(),
  prepare: vi.fn(),
  notice: vi.fn(),
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  readOwnerExportProfile: services.account,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  listOwnedSites: services.cases,
}));
vi.mock("../modules/content/dist/composition.js", () => ({
  readExportSnapshotFiles: services.files,
  readSiteDraft: services.draft,
}));
vi.mock("../modules/publishing/dist/composition.js", () => ({
  readExportVersions: services.versions,
}));
vi.mock("../modules/usage/dist/composition.js", () => ({
  readExportUsage: services.usage,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  readSiteActivity: services.activity,
  readQueuedOwnerExport: services.request,
  failOwnerExport: services.fail,
  prepareOwnerExport: services.prepare,
}));
vi.mock("../modules/communications/dist/composition.js", () => ({
  recordArchiveReadyNotification: services.notice,
}));

it("prepares only the current owner's readable draft and version ZIP and publishes after a second authorization check", async () => {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const manager = {
    transaction: async (mode: unknown, apply?: (manager: unknown) => unknown) =>
      (apply ?? (mode as (manager: unknown) => unknown))(manager),
  } as unknown as Parameters<typeof prepareOwnerArchive>[0];
  const account = {
    id: accountId,
    email: "owner@example.test",
    deletionDueAt: null,
  };
  services.request.mockResolvedValue({ id, accountId });
  services.account.mockResolvedValue(account);
  services.cases.mockResolvedValue([
    {
      id: siteId,
      name: "Atlas",
      label: "atlas",
      state: "online",
      trashExpiresAt: null,
    },
    { id: "purging", state: "purging" },
  ]);
  services.draft.mockResolvedValue({ id: draftId, revision: 1 });
  services.versions.mockResolvedValue([
    {
      id: versionId,
      number: 7,
      trashExpiresAt: null,
      previewToken: "never exported",
    },
    { id: "expired", number: 8, trashExpiresAt: new Date(0) },
  ]);
  services.files.mockResolvedValue([
    { path: "index.html", sha256: "a".repeat(64), size: 5 },
  ]);
  services.usage.mockResolvedValue([]);
  services.activity.mockResolvedValue([]);
  services.prepare.mockResolvedValue(true);
  const store = vi.fn(
    async (_owner: string, _archive: string, stream: Readable) => {
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(Buffer.from(chunk));
      const zip = Buffer.concat(chunks);
      expect(zip.subarray(0, 4).toString("hex")).toBe("504b0304");
      expect(zip.includes("codomain.json")).toBe(true);
      expect(zip.includes(`sites/${siteId}/draft/index.html`)).toBe(true);
      expect(zip.includes(`sites/${siteId}/versions/7/index.html`)).toBe(true);
      expect(zip.includes("/versions/8/")).toBe(false);
    },
  );
  const discard = vi.fn();
  const content = { streamVerified: vi.fn(() => Readable.from(["hello"])) };
  const notify = vi.fn();
  await prepareOwnerArchive(
    manager,
    id,
    { store, discard },
    content,
    "example.test",
    notify,
  );
  expect(services.files.mock.calls.map(([, scope]) => scope)).toEqual([
    { accountId, siteId, snapshotId: draftId },
    { accountId, siteId, snapshotId: versionId },
  ]);
  expect(services.account).toHaveBeenLastCalledWith(
    manager,
    accountId,
    expect.any(Date),
    "pessimistic_read",
  );
  expect(services.prepare).toHaveBeenCalledWith(
    manager,
    { id, accountId, archiveId: expect.any(String) },
    expect.any(Date),
    null,
  );
  expect(services.notice).toHaveBeenCalledWith(manager, {
    accountId,
    archiveId: id,
    occurredAt: expect.any(Date),
  });
  expect(notify).toHaveBeenCalledExactlyOnceWith(accountId);
  expect(discard).not.toHaveBeenCalled();
  services.account
    .mockResolvedValueOnce(account)
    .mockResolvedValueOnce(undefined);
  await prepareOwnerArchive(
    manager,
    id,
    { store, discard },
    content,
    "example.test",
    notify,
  );
  expect(discard).toHaveBeenCalledExactlyOnceWith(
    accountId,
    expect.any(String),
  );
  expect(notify).toHaveBeenCalledTimes(1);

  services.account.mockResolvedValueOnce(undefined);
  await prepareOwnerArchive(
    manager,
    id,
    { store, discard },
    content,
    "example.test",
    notify,
  );
  expect(services.fail).toHaveBeenCalledExactlyOnceWith(manager, id);
  expect(store).toHaveBeenCalledTimes(2);

  const failure = new Error("Storage unavailable");
  store.mockRejectedValueOnce(failure);
  await expect(
    prepareOwnerArchive(
      manager,
      id,
      { store, discard },
      content,
      "example.test",
      notify,
    ),
  ).rejects.toThrow(failure);
  expect(discard).toHaveBeenCalledTimes(2);
  expect(notify).toHaveBeenCalledTimes(1);
});
