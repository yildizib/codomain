import { afterEach, beforeEach, expect, it, vi } from "vitest";

const {
  database,
  verifyRestoredContent,
  removeUnreferencedRestoredFiles,
  readSiteAccountId,
  readSiteDraft,
  readExportVersions,
  holdRestoredOperations,
  holdRestoredMail,
  rescheduleRestoredSeoReports,
} = vi.hoisted(() => ({
  database: { initialize: vi.fn(), transaction: vi.fn(), destroy: vi.fn() },
  verifyRestoredContent: vi.fn(),
  removeUnreferencedRestoredFiles: vi.fn(),
  readSiteAccountId: vi.fn(),
  readSiteDraft: vi.fn(),
  readExportVersions: vi.fn(),
  holdRestoredOperations: vi.fn(),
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
}));
vi.mock("../modules/communications/dist/composition.js", () => ({
  holdRestoredMail,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({ readSiteAccountId }));

const previousExitCode = process.exitCode;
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
  process.exitCode = previousExitCode;
  vi.restoreAllMocks();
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
