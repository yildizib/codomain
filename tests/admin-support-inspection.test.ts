import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import {
  inspectSupportSite,
  listSupportSites,
  readSupportDuration,
  readSupportFile,
} from "../apps/api/src/admin-support";

const stores = vi.hoisted(() => ({
  sites: vi.fn(),
  draft: vi.fn(),
  versions: vi.fn(),
  files: vi.fn(),
  file: vi.fn(),
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  listOwnedSites: stores.sites,
}));
vi.mock("../modules/publishing/dist/composition.js", () => ({
  readExportVersions: stores.versions,
}));
vi.mock("../modules/content/dist/composition.js", () => ({
  readSiteDraft: stores.draft,
  readExportSnapshotFiles: stores.files,
  readDraftFile: stores.file,
}));

it("projects owned site, draft and retained-version content without customer credentials or share URLs", async () => {
  const accountId = randomUUID();
  const siteId = randomUUID();
  const foreign = randomUUID();
  const draftId = randomUUID();
  const versionId = randomUUID();
  const manager = {} as Parameters<typeof inspectSupportSite>[0];
  stores.sites.mockResolvedValue([
    { id: siteId, name: "Atlas", state: "online", label: "customer-address" },
    { id: "purging", state: "purging" },
    { id: "expired", state: "trashed", trashExpiresAt: new Date(0) },
  ]);
  stores.draft.mockResolvedValue({
    id: draftId,
    revision: 3,
    settings: { draftUrl: "secret" },
  });
  stores.versions.mockResolvedValue([
    { id: versionId, number: 2, description: null, previewToken: "secret" },
    { id: "expired", number: 3, trashExpiresAt: new Date(0) },
  ]);
  stores.files.mockResolvedValue([
    { path: "index.html", size: 24, sha256: "private-digest" },
  ]);
  stores.file.mockResolvedValue({
    path: "index.html",
    sha256: "private-digest",
  });
  const site = { id: siteId, name: "Atlas", state: "online" };
  expect(await listSupportSites(manager, accountId)).toEqual([site]);
  expect(await inspectSupportSite(manager, accountId, foreign)).toBeUndefined();
  expect(await inspectSupportSite(manager, accountId, siteId)).toEqual({
    site,
    draft: { revision: 3, files: [{ path: "index.html", size: 24 }] },
    versions: [
      {
        number: 2,
        description: null,
        files: [{ path: "index.html", size: 24 }],
      },
    ],
  });
  expect(stores.files.mock.calls.map(([, options]) => options)).toEqual([
    { accountId, siteId, snapshotId: versionId },
    { accountId, siteId, snapshotId: draftId },
  ]);
  const path = "index.html";
  expect(
    await readSupportFile(manager, accountId, foreign, { path }),
  ).toBeUndefined();
  expect(
    await readSupportFile(manager, accountId, siteId, { path, version: 3 }),
  ).toBeUndefined();
  expect(
    await readSupportFile(manager, accountId, siteId, { path, version: 2 }),
  ).toEqual({ path, sha256: "private-digest" });
  expect(stores.file).toHaveBeenLastCalledWith(
    manager,
    { accountId, siteId, snapshotId: versionId },
    [path],
  );
  await readSupportFile(manager, accountId, siteId, { path });
  expect(stores.file).toHaveBeenLastCalledWith(
    manager,
    { accountId, siteId, snapshotId: draftId },
    [path],
  );
  expect(readSupportDuration(undefined)).toBe(30);
  expect(readSupportDuration("12")).toBe(12);
  expect(() => readSupportDuration("0")).toThrow(
    "CODOMAIN_SUPPORT_DURATION_MINUTES",
  );
});
