import { afterEach, beforeEach, expect, it, vi } from "vitest";

const {
  database,
  verifyRestoredContent,
  removeUnreferencedRestoredFiles,
  readSiteAccountId,
  readSiteDraft,
  readExportVersions,
  holdRestoredOperations,
  recordAdminAudit,
  holdRestoredMail,
  rescheduleRestoredSeoReports,
} = vi.hoisted(() => ({
  database: {
    manager: {},
    initialize: vi.fn(),
    transaction: vi.fn(),
    destroy: vi.fn(),
  },
  verifyRestoredContent: vi.fn(),
  removeUnreferencedRestoredFiles: vi.fn(),
  readSiteAccountId: vi.fn(),
  readSiteDraft: vi.fn(),
  readExportVersions: vi.fn(),
  holdRestoredOperations: vi.fn(),
  recordAdminAudit: vi.fn(),
  holdRestoredMail: vi.fn(),
  rescheduleRestoredSeoReports: vi.fn(),
}));
vi.mock("../apps/worker/src/database", () => ({
  createWorkerDatabase: () => database,
}));
vi.mock("../modules/content/dist/composition.js", () => ({
  PrivateUploadFiles: class {},
  verifyRestoredContent,
  removeUnreferencedRestoredFiles,
  readSiteDraft,
}));
vi.mock("../modules/publishing/dist/composition.js", () => ({
  readExportVersions,
  rescheduleRestoredSeoReports,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  holdRestoredOperations,
  recordAdminAudit,
}));
vi.mock("../modules/communications/dist/composition.js", () => ({
  holdRestoredMail,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({ readSiteAccountId }));

const previousExitCode = process.exitCode;
const previousArgs = process.argv;
const manager = {};
type AssertSnapshot = (reference: {
  accountId: string;
  siteId: string;
  snapshotId: string;
}) => Promise<void>;
const owner = "owner";
const site = "site";

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  process.exitCode = undefined;
  database.transaction.mockImplementation(
    (operation: (transaction: typeof manager) => Promise<unknown>) =>
      operation(manager),
  );
});
afterEach(() => {
  process.argv = previousArgs;
  process.exitCode = previousExitCode;
  vi.restoreAllMocks();
});

it("records proof in the isolated database only after file verification and pruning", async () => {
  const point = "89caf3f3-64bc-439d-a0e2-4605254ac062";
  const manifest = "a".repeat(64);
  process.argv = [
    ...previousArgs.slice(0, 2),
    "--record-load",
    point,
    manifest,
  ];
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../apps/worker/src/verify-restored-content");
  const id = log.mock.calls[0]?.[0];
  expect(id).toMatch(/^[a-f0-9-]{36}$/);
  expect(recordAdminAudit).toHaveBeenCalledWith(
    database.manager,
    {
      actor: "recovery-cli",
      action: "recovery.load.verified",
      occurredAt: expect.any(Date),
      outcome: "succeeded",
      details: {
        scope: "platform",
        previous: point,
        backupManifestSha256: manifest,
      },
    },
    id,
  );
  expect(
    removeUnreferencedRestoredFiles.mock.invocationCallOrder[0],
  ).toBeLessThan(recordAdminAudit.mock.invocationCallOrder[0]!);
});

it("validates draft and version ownership before discarding any unreferenced file", async () => {
  readSiteAccountId.mockResolvedValue(owner);
  readSiteDraft.mockResolvedValue({ id: "draft" });
  readExportVersions.mockResolvedValue([{ id: "version" }]);
  const retained = new Map();
  verifyRestoredContent.mockImplementation(
    async (
      _manager: unknown,
      _files: unknown,
      assertSnapshot: AssertSnapshot,
    ) => {
      await assertSnapshot({
        accountId: owner,
        siteId: site,
        snapshotId: "draft",
      });
      await assertSnapshot({
        accountId: owner,
        siteId: site,
        snapshotId: "version",
      });
      return retained;
    },
  );
  await import("../apps/worker/src/verify-restored-content");
  expect(readSiteAccountId).toHaveBeenCalledExactlyOnceWith(manager, site);
  expect(removeUnreferencedRestoredFiles).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    retained,
  );
  expect(database.destroy).toHaveBeenCalledOnce();
  expect(holdRestoredOperations).toHaveBeenCalledExactlyOnceWith(
    manager,
    expect.any(Date),
  );
  expect(holdRestoredMail).toHaveBeenCalledExactlyOnceWith(
    manager,
    expect.any(Date),
  );
  expect(rescheduleRestoredSeoReports).toHaveBeenCalledExactlyOnceWith(
    manager,
    expect.any(Date),
  );
  expect(process.exitCode).toBeUndefined();
});

it.each([
  { actualOwner: null, snapshotId: "version" },
  { actualOwner: owner, snapshotId: "not-a-version" },
  { actualOwner: "another-owner", snapshotId: "version" },
])(
  "keeps the recovery fenced when archived content does not resolve to an owned snapshot",
  async ({ actualOwner, snapshotId }) => {
    readSiteAccountId.mockResolvedValue(actualOwner);
    readSiteDraft.mockResolvedValue(null);
    readExportVersions.mockResolvedValue([{ id: "version" }]);
    verifyRestoredContent.mockImplementation(
      (_manager: unknown, _files: unknown, assertSnapshot: AssertSnapshot) =>
        assertSnapshot({ accountId: owner, siteId: site, snapshotId }),
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await import("../apps/worker/src/verify-restored-content");
    expect(removeUnreferencedRestoredFiles).not.toHaveBeenCalled();
    expect(holdRestoredOperations).not.toHaveBeenCalled();
    expect(database.destroy).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith(
      "Restored content verification failed; keep ingress closed.",
    );
    expect(process.exitCode).toBe(1);
  },
);
