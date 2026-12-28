import { beforeEach, expect, it, vi } from "vitest";
import { applyScopedSite } from "../apps/worker/src/apply-scoped-site";

const f = vi.hoisted(() => ({
  readExportSnapshotFiles: vi.fn(),
  readSiteDraft: vi.fn(),
  replaceScopedSiteContent: vi.fn(),
  readPublishingSite: vi.fn(),
  readScopedRestoreVersions: vi.fn(),
  replaceScopedRestoreVersions: vi.fn(),
  revokeDraftLink: vi.fn(),
  readScopedRestoreSite: vi.fn(),
  replaceScopedRestoreSites: vi.fn(),
  hasSiteDeletion: vi.fn(),
  hasVersionDeletion: vi.fn(),
  lockActiveAdmin: vi.fn(),
  lockSiteOwnerAccess: vi.fn(),
  lockSiteCapacity: vi.fn(),
  captureScopedRestoreBackup: vi.fn(),
  consumeScopedRestoreAuthorization: vi.fn(),
  claimScopedRestoreAuthorization: vi.fn(),
  recordAdminAudit: vi.fn(),
  previewScopedRestore: vi.fn(),
}));
vi.mock("../modules/content/dist/composition.js", () => f);
vi.mock("../modules/publishing/dist/composition.js", () => f);
vi.mock("../modules/identity/dist/composition.js", () => f);
vi.mock("../modules/sites/dist/composition.js", () => f);
vi.mock("../modules/usage/dist/composition.js", () => f);
vi.mock("../modules/operations/dist/composition.js", () => f);
vi.mock("../apps/worker/src/scoped-restore-preview", async (original) => ({
  ...(await original<
    typeof import("../apps/worker/src/scoped-restore-preview")
  >()),
  previewScopedRestore: f.previewScopedRestore,
}));

type Input = Parameters<typeof applyScopedSite>[0];
type Manager = Input["current"]["manager"];
const active = {} as Manager;
const source = {} as Manager;
const target = { scope: "site", accountId: "owner", siteId: "site" } as const;
const command = {
  kind: "scoped-restore",
  target,
  backupManifestSha256: "manifest",
  previewSha256: "reviewed",
  reason: "Fixture recovery",
} as const;
const currentFiles = {
  stage: vi.fn(),
  discardStaged: vi.fn(),
  streamVerified: vi.fn(),
  verifiedHashes: vi.fn(),
};
const allocate = vi.fn();
const verifyBoundary = vi.fn();
const site = (name: string) => ({ id: "site", name, state: "online" });
const file = (sha256: string) => ({ path: "index.html", sha256, size: 4 });
const apply = (changes: Partial<Input> = {}) =>
  applyScopedSite({
    current: {
      transaction: (_level: string, run: (m: Manager) => unknown) =>
        run(active),
    } as unknown as Input["current"],
    archived: {
      transaction: (_level: string, run: (m: Manager) => unknown) =>
        run(source),
    } as unknown as Input["archived"],
    actor: { adminId: "admin", version: 3, sessionDigest: "session" },
    authorizationId: "approval",
    requestId: "request",
    command,
    evidence: {
      point: "point",
      manifestSha256: "manifest",
      ledgerSha256: "ledger",
    },
    currentFiles: currentFiles as unknown as Input["currentFiles"],
    archivedFiles: {
      streamVerified: vi.fn(),
    } as unknown as Input["archivedFiles"],
    backupDirectory: "/backup",
    verifyBoundary,
    ...changes,
  });

beforeEach(() => {
  vi.resetAllMocks();
  f.previewScopedRestore.mockResolvedValue({ previewSha256: "reviewed" });
  f.lockActiveAdmin.mockResolvedValue(true);
  f.lockSiteOwnerAccess.mockResolvedValue("available");
  f.lockSiteCapacity.mockResolvedValue({ limit: 1, inUse: 1, allocate });
  f.claimScopedRestoreAuthorization.mockResolvedValue(true);
  f.consumeScopedRestoreAuthorization.mockResolvedValue(true);
  f.hasSiteDeletion.mockResolvedValue(false);
  f.hasVersionDeletion.mockResolvedValue(false);
  f.readScopedRestoreSite.mockImplementation(async (manager) =>
    site(manager === active ? "current" : "archived"),
  );
  f.readPublishingSite.mockImplementation(async (manager) => ({
    lastVersionNumber: manager === active ? 7 : 1,
  }));
  f.readScopedRestoreVersions.mockImplementation(async (manager) =>
    manager === active ? [{ id: "v1" }, { id: "v7" }] : [{ id: "v1" }],
  );
  f.readSiteDraft.mockImplementation(async (manager) =>
    manager === active
      ? { id: "draft-now", settings: {} }
      : { id: "draft-then", settings: { spa: true } },
  );
  f.readExportSnapshotFiles.mockImplementation(async (manager, scope) => [
    file(`${manager === active ? "now" : "then"}-${scope.snapshotId}`),
  ]);
  f.captureScopedRestoreBackup.mockResolvedValue({
    id: "backup",
    sha256: "proof",
  });
  f.replaceScopedRestoreSites.mockResolvedValue(0);
  currentFiles.verifiedHashes.mockResolvedValue([]);
  currentFiles.stage.mockResolvedValue({ status: "staged" });
  currentFiles.discardStaged.mockResolvedValue(undefined);
});

it("backs up every current snapshot and replaces the whole site in one audited transaction", async () => {
  await expect(apply()).resolves.toEqual({ id: "backup", sha256: "proof" });
  expect(f.captureScopedRestoreBackup).toHaveBeenCalledWith(
    "/backup",
    {
      state: {
        target,
        site: site("current"),
        publishing: { lastVersionNumber: 7 },
        versions: [{ id: "v1" }, { id: "v7" }],
        draft: { id: "draft-now", settings: {} },
      },
      files: ["v1", "v7", "draft-now"].map((snapshotId) => ({
        ...file(`now-${snapshotId}`),
        snapshotId,
      })),
    },
    expect.any(Function),
  );
  expect(currentFiles.stage.mock.calls.map(([, { sha256 }]) => sha256)).toEqual(
    ["then-v1", "then-draft-then"],
  );
  expect(f.replaceScopedRestoreSites).toHaveBeenCalledWith(
    active,
    "owner",
    [site("archived")],
    [],
    expect.any(Date),
  );
  expect(f.revokeDraftLink).toHaveBeenCalledWith(active, "site");
  expect(f.replaceScopedSiteContent).toHaveBeenCalledWith(
    active,
    { accountId: "owner", siteId: "site" },
    {
      draft: { settings: { spa: true }, files: [file("then-draft-then")] },
      versions: [{ snapshotId: "v1", files: [file("then-v1")] }],
    },
    currentFiles,
    expect.any(String),
    expect.any(Date),
  );
  expect(f.replaceScopedRestoreVersions).toHaveBeenCalledWith(
    active,
    "site",
    { publishing: { lastVersionNumber: 1 }, versions: [{ id: "v1" }] },
    expect.any(Date),
  );
  expect(allocate).not.toHaveBeenCalled();
  expect(f.recordAdminAudit).toHaveBeenCalledExactlyOnceWith(
    active,
    expect.objectContaining({
      action: "restore.site.replaced",
      details: expect.objectContaining({ preRestoreBackupId: "backup" }),
    }),
    "request",
  );
  expect(f.lockSiteCapacity.mock.invocationCallOrder[0]).toBeLessThan(
    f.lockSiteOwnerAccess.mock.invocationCallOrder[0]!,
  );
});

it("allocates a slot for an absent site even above the limit", async () => {
  f.readScopedRestoreSite.mockImplementation(async (manager) =>
    manager === active ? null : site("archived"),
  );
  f.readScopedRestoreVersions.mockResolvedValue([]);
  f.readSiteDraft.mockResolvedValue(null);
  f.replaceScopedRestoreSites.mockResolvedValue(1);
  await apply();
  expect(allocate).toHaveBeenCalledOnce();
  expect(f.captureScopedRestoreBackup.mock.calls[0]?.[1]).toMatchObject({
    state: { site: null, versions: [], draft: null },
    files: [],
  });
});

it("refuses deleted, trashed or unavailable sites before taking a backup", async () => {
  f.hasSiteDeletion.mockResolvedValueOnce(true);
  await expect(apply()).rejects.toThrow("permanently deleted");
  f.hasVersionDeletion.mockResolvedValueOnce(true);
  await expect(apply()).rejects.toThrow("permanently deleted");
  f.readScopedRestoreSite.mockResolvedValueOnce({
    ...site("current"),
    state: "trash",
  });
  await expect(apply()).rejects.toThrow("trash");
  f.readScopedRestoreSite
    .mockResolvedValueOnce(site("current"))
    .mockResolvedValueOnce(null);
  await expect(apply()).rejects.toThrow("unavailable");
  await expect(
    apply({
      command: {
        ...command,
        target: { scope: "account", accountId: "owner" },
      },
    }),
  ).rejects.toThrow("exact verified site scope");
  expect(f.captureScopedRestoreBackup).not.toHaveBeenCalled();
});

it("stops when the site changes during backup or its owner is restricted", async () => {
  f.captureScopedRestoreBackup.mockImplementationOnce(async () => {
    f.readSiteDraft.mockResolvedValue({ id: "edited", settings: {} });
    return { id: "backup", sha256: "proof" };
  });
  await expect(apply()).rejects.toThrow("no longer matches");
  f.lockSiteOwnerAccess.mockResolvedValueOnce("suspended");
  await expect(apply()).rejects.toThrow("no longer eligible");
  expect(f.replaceScopedRestoreSites).not.toHaveBeenCalled();
  expect(f.consumeScopedRestoreAuthorization).not.toHaveBeenCalled();
  expect(currentFiles.discardStaged).toHaveBeenCalledTimes(2);
});
