import { beforeEach, expect, it, vi } from "vitest";
import type { ScopedRestoreTarget } from "../contracts/src/admin";
import { previewScopedRestore } from "../apps/worker/src/scoped-restore-preview";

const readers = vi.hoisted(() => ({
  listOwnedSites: vi.fn(),
  readSiteAccountId: vi.fn(),
  readScopedRestoreSite: vi.fn(),
  readOwnerExportProfile: vi.fn(),
  readScopedRestoreAccount: vi.fn(),
  readPublishingSite: vi.fn(),
  readRetiredVersionFloor: vi.fn(),
  readExportVersions: vi.fn(),
  readSiteDraft: vi.fn(),
  readExportSnapshotFiles: vi.fn(),
}));
vi.mock("../modules/sites/dist/composition.js", () => readers);
vi.mock("../modules/identity/dist/composition.js", () => readers);
vi.mock("../modules/publishing/dist/composition.js", () => readers);
vi.mock("../modules/content/dist/composition.js", () => readers);

type Manager = Parameters<typeof previewScopedRestore>[0];
const current = {} as Manager;
const archived = {} as Manager;
const now = new Date("2026-01-02T00:00:00.000Z");
const evidence = {
  point: "89caf3f3-64bc-439d-a0e2-4605254ac062",
  manifestSha256: "a".repeat(64),
  ledgerSha256: "b".repeat(64),
};
const first = { id: "first", label: "first" };
const second = { id: "second", label: "second" };
const accountId = "owner";
const version = { id: "version-a", number: 1, settings: { y: 2, x: 1 } };
const next = { id: "version-b", number: 2 };
const file = (path: string, sha256 = "digest") => ({ path, sha256, size: 4 });
const preview = (target: ScopedRestoreTarget, proof = evidence) =>
  previewScopedRestore(current, archived, target, proof, now);

beforeEach(() => {
  vi.resetAllMocks();
  readers.readOwnerExportProfile.mockResolvedValue({
    id: accountId,
    email: "private@example.test",
  });
  readers.readSiteAccountId.mockResolvedValue(accountId);
  readers.listOwnedSites.mockImplementation(async (manager) =>
    manager === current ? [first, second] : [first],
  );
  readers.readPublishingSite.mockResolvedValue({
    liveVersionId: version.id,
    lastVersionNumber: 2,
  });
  readers.readRetiredVersionFloor.mockResolvedValue(0);
  readers.readSiteDraft.mockResolvedValue({ id: "draft" });
  readers.readExportVersions.mockImplementation(async (manager) =>
    manager === current ? [version, next] : [version],
  );
  readers.readExportSnapshotFiles.mockImplementation(
    async (manager, { snapshotId }) => {
      if (snapshotId === "draft") return [file("draft.html")];
      if (snapshotId === next.id) return [file("current-only.html")];
      return manager === current
        ? [file("gone.html"), file("same.html"), file("updated.html", "old")]
        : [file("added.html"), file("same.html"), file("updated.html", "new")];
    },
  );
});

it("previews account-wide loss and replacements without exposing profile data", async () => {
  const result = await preview({ scope: "account", accountId });
  expect(result).toMatchObject({
    point: evidence.point,
    backupManifestSha256: evidence.manifestSha256,
    currentAccountPresent: true,
    sites: [
      {
        siteId: first.id,
        versions: [
          {
            id: version.id,
            files: {
              added: ["added.html"],
              removed: ["gone.html"],
              replaced: ["updated.html"],
            },
          },
          {
            id: next.id,
            archivedNumber: null,
            files: { removed: ["current-only.html"] },
          },
        ],
      },
      {
        siteId: second.id,
        archivedHostname: null,
        draftFiles: { removed: ["draft.html"] },
      },
    ],
  });
  expect(JSON.stringify(result)).not.toContain("private@example.test");
});

it("reads files only in the selected site or version", async () => {
  const site = await preview({ scope: "site", accountId, siteId: first.id });
  expect(site.sites.map(({ siteId }) => siteId)).toEqual([first.id]);
  expect(
    readers.readExportSnapshotFiles.mock.calls.every(
      ([, scope]) => scope.accountId === accountId && scope.siteId === first.id,
    ),
  ).toBe(true);
  readers.readExportSnapshotFiles.mockClear();
  readers.readSiteDraft.mockClear();
  const selected = await preview({
    scope: "version",
    accountId,
    siteId: first.id,
    versionId: version.id,
  });
  expect(selected.sites[0]).toMatchObject({
    draftFiles: null,
    versions: [{ id: version.id }],
  });
  expect(readers.readSiteDraft).not.toHaveBeenCalled();
  expect(
    readers.readExportSnapshotFiles.mock.calls.map(
      ([, scope]) => scope.snapshotId,
    ),
  ).toEqual([version.id, version.id]);
  expect(selected.previewSha256).not.toBe(site.previewSha256);
});

it("binds the preview to the point, manifest, witnessed state and current scoped content", async () => {
  const target = {
    scope: "version",
    accountId,
    siteId: first.id,
    versionId: version.id,
  } as const;
  const initial = await preview(target);
  expect(initial.previewSha256).toMatch(/^[a-f0-9]{64}$/);
  readers.readExportVersions.mockImplementation(async () => [
    { ...version, settings: { x: 1, y: 2 } },
  ]);
  const stable = await preview(target);
  readers.readExportVersions.mockImplementation(async () => [version]);
  expect((await preview(target)).previewSha256).toBe(stable.previewSha256);
  for (const changed of [
    { point: "another-point" },
    { manifestSha256: "c".repeat(64) },
    { ledgerSha256: "d".repeat(64) },
  ]) {
    expect(
      (await preview(target, { ...evidence, ...changed })).previewSha256,
    ).not.toBe(stable.previewSha256);
  }
  readers.readExportSnapshotFiles.mockImplementation(async (manager) =>
    manager === current ? [file("new-current-work")] : [file("added.html")],
  );
  expect((await preview(target)).previewSha256).not.toBe(stable.previewSha256);
});

it("refuses unrelated site ownership and absent archived versions", async () => {
  readers.readSiteAccountId.mockResolvedValueOnce("someone-else");
  await expect(
    preview({ scope: "site", accountId, siteId: first.id }),
  ).rejects.toThrow("verified ownership");
  await expect(
    preview({
      scope: "version",
      accountId,
      siteId: first.id,
      versionId: "missing",
    }),
  ).rejects.toThrow("unavailable");
});

it("binds a site preview to settings the summary does not show", async () => {
  const target = { scope: "site", accountId, siteId: first.id } as const;
  const initial = await preview(target);
  readers.readScopedRestoreSite.mockImplementation(async (manager) => ({
    description: manager === current ? "edited later" : "archived",
  }));
  const edited = await preview(target);
  expect(edited.previewSha256).not.toBe(initial.previewSha256);
  expect(JSON.stringify(edited)).not.toContain("edited later");
});

it("shows and binds the last number of a site that an earlier restore removed", async () => {
  const target = { scope: "site", accountId, siteId: first.id } as const;
  readers.listOwnedSites.mockImplementation(async (manager) =>
    manager === current ? [] : [first],
  );
  readers.readSiteAccountId.mockImplementation(async (manager) =>
    manager === current ? undefined : accountId,
  );
  const initial = await preview(target);
  expect(initial.sites[0]?.minimumVersionFloor).toBe(2);
  readers.readRetiredVersionFloor.mockResolvedValue(10);
  const retired = await preview(target);
  expect(retired.sites[0]?.minimumVersionFloor).toBe(10);
  expect(retired.previewSha256).not.toBe(initial.previewSha256);
  expect(readers.readRetiredVersionFloor).toHaveBeenCalledWith(
    current,
    first.id,
  );
});

it("does not bind a site preview to changes in another site", async () => {
  const target = { scope: "site", accountId, siteId: first.id } as const;
  const initial = await preview(target);
  readers.listOwnedSites.mockImplementation(async (manager) =>
    manager === current ? [first, { ...second, label: "changed" }] : [first],
  );
  expect((await preview(target)).previewSha256).toBe(initial.previewSha256);
});

it("binds an account preview to settings the summary does not show", async () => {
  const target = { scope: "account", accountId } as const;
  const initial = await preview(target);
  readers.readScopedRestoreAccount.mockImplementation(async (manager) => ({
    onboardingStatus: manager === current ? "completed later" : "archived",
  }));
  const edited = await preview(target);
  expect(edited.previewSha256).not.toBe(initial.previewSha256);
  expect(JSON.stringify(edited)).not.toContain("completed later");
  readers.readScopedRestoreAccount.mockClear();
  await preview({ scope: "site", accountId, siteId: first.id });
  expect(readers.readScopedRestoreAccount).not.toHaveBeenCalled();
});
