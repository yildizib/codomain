import { expect, it, vi } from "vitest";
import { createUploadWorker } from "../apps/worker/src/upload-worker";

const stubs = vi.hoisted(() => ({
  pending: vi.fn(),
  begin: vi.fn(),
  finish: vi.fn(),
  inspect: vi.fn(),
  commit: vi.fn(),
  prune: vi.fn(),
  exists: vi.fn(),
  scan: vi.fn(),
  verify: vi.fn(),
  staged: vi.fn(),
  orphan: vi.fn(),
  files: {
    readStaged: vi.fn(),
    readVerified: vi.fn(),
    discardStaged: vi.fn(),
    stagedUploadIds: vi.fn(),
    discardStagedBefore: vi.fn(),
    verifiedAccountIds: vi.fn(),
    verifiedHashes: vi.fn(),
    discardVerified: vi.fn(),
  },
  audit: vi.fn(),
  activity: vi.fn(),
  alert: vi.fn(),
  lock: vi.fn(),
  link: vi.fn(),
}));

vi.mock("../modules/content/dist/composition.js", () => ({
  PostgresUploadAdmission: class {
    inspect = stubs.inspect;
  },
  PostgresUploadCommit: class {
    finish = stubs.commit;
  },
  PrivateUploadFiles: class {
    constructor() {
      return stubs.files;
    }
  },
  readDraftLeaseSeconds: () => 900,
  pruneExpiredUploads: stubs.prune,
  uploadSessionExists: stubs.exists,
  scanWithClamAv: stubs.scan,
  verifyUploadFile: stubs.verify,
  discardOrphanedUploadFiles: stubs.orphan,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  PostgresMcpOperations: class {
    pendingUploadCommits = stubs.pending;
    startUploadCommit = stubs.begin;
    finishUploadCommit = stubs.finish;
  },
  mcpOperationUpdatesChannel: "fixture",
  recordAdminAudit: stubs.audit,
  recordSiteActivity: stubs.activity,
  recordUploadAlerts: stubs.alert,
}));
vi.mock("../modules/usage/dist/composition.js", () => ({
  lockStorageCapacity: stubs.lock,
  lockExistingAccountCapacity: async () => ({}),
}));
vi.mock("../modules/sites/dist/composition.js", async (original) => ({
  ...(await original<typeof import("../modules/sites/src/composition")>()),
  lockDraftLinkSite: vi
    .fn()
    .mockResolvedValue({ label: "fixture", generation: 0 }),
}));
vi.mock("../modules/publishing/dist/composition.js", async (original) => ({
  ...(await original<typeof import("../modules/publishing/src/composition")>()),
  ensureDraftLink: stubs.link,
}));

it("processes durable upload receipts, keeps scanner outages retryable and records infection alerts", async () => {
  const accountId = crypto.randomUUID();
  const tokenId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const linkToken = "a".repeat(48);
  const job = () => ({
    id: crypto.randomUUID(),
    accountId,
    tokenId,
    input: { status: "queued", siteId, uploadId: crypto.randomUUID() },
  });
  const clean = job();
  const infected = job();
  const unavailable = job();
  const missing = job();
  const cancelled = job();
  const orphanId = crypto.randomUUID();
  const manager = {};
  const database = {
    manager,
    transaction: (execute: (transaction: object) => unknown) =>
      execute(manager),
  } as Parameters<typeof createUploadWorker>[0];
  const publisher = { publish: vi.fn(), disconnect: vi.fn() };
  const file = { path: "index.html", size: 10, sha256: "a".repeat(64) };
  const second = { ...file, path: "cached.html", sha256: "b".repeat(64) };
  const available = {
    status: "available",
    upload: {
      processingUntil: new Date(Date.now() + 10_000),
      files: [file, second],
      missing: [file],
    },
  };
  const observed: unknown[] = [];
  stubs.pending.mockResolvedValue([
    clean,
    infected,
    unavailable,
    missing,
    cancelled,
  ]);
  stubs.begin.mockImplementation(async (id) => id !== cancelled.id);
  stubs.inspect
    .mockResolvedValueOnce(available)
    .mockResolvedValueOnce(available)
    .mockResolvedValueOnce(available)
    .mockResolvedValueOnce({ status: "not-found" });
  stubs.finish.mockImplementation(async (id, execute) => {
    observed.push([id, await execute(manager)]);
    return true;
  });
  stubs.commit
    .mockResolvedValueOnce({ status: "committed", draftId, revision: 1 })
    .mockResolvedValueOnce({ status: "infected" });
  stubs.link.mockResolvedValue(linkToken);
  stubs.files.readStaged.mockResolvedValue(Buffer.alloc(10));
  stubs.files.readVerified.mockResolvedValue(Buffer.alloc(10));
  stubs.files.stagedUploadIds.mockResolvedValue([
    orphanId,
    unavailable.input.uploadId,
  ]);
  stubs.exists.mockImplementation(
    async (_manager, uploadId) => uploadId !== orphanId,
  );
  stubs.files.verifiedAccountIds.mockResolvedValue([accountId]);
  stubs.files.verifiedHashes.mockResolvedValue([file.sha256]);
  stubs.orphan.mockImplementation(
    async (_manager, _accountId, hashes, remove) => remove(hashes[0]),
  );
  stubs.verify.mockImplementation(async (_file, bytes, scan) => scan(bytes));
  stubs.scan
    .mockResolvedValueOnce("clean")
    .mockResolvedValueOnce("infected")
    .mockResolvedValueOnce("unavailable");

  const worker = createUploadWorker(database, {}, "fixture", publisher);
  try {
    await worker.sweep();
    expect(observed).toEqual([
      [
        clean.id,
        {
          status: "completed",
          result: {
            status: "committed",
            draftId,
            revision: 1,
            draftUrl: `http://draft-${linkToken}.fixture.codomain.test`,
          },
        },
      ],
      [infected.id, { status: "failed", result: { status: "infected" } }],
      [missing.id, { status: "failed", result: { status: "stale" } }],
    ]);
    expect(stubs.files.readVerified).toHaveBeenCalledExactlyOnceWith(
      accountId,
      second.sha256,
      expect.any(AbortSignal),
    );
    expect(stubs.audit).toHaveBeenCalledExactlyOnceWith(
      manager,
      expect.objectContaining({ action: "upload.infected" }),
    );
    expect(stubs.alert).toHaveBeenCalledExactlyOnceWith(
      manager,
      accountId,
      expect.any(Date),
    );
    expect(stubs.files.discardStaged.mock.calls.flat()).toEqual([
      clean.input.uploadId,
      infected.input.uploadId,
      orphanId,
    ]);
    expect(stubs.files.discardVerified).toHaveBeenCalledExactlyOnceWith(
      accountId,
      file.sha256,
    );
    expect(publisher.publish).toHaveBeenCalledWith("fixture", accountId);
  } finally {
    worker.close();
  }
  expect(publisher.disconnect).toHaveBeenCalledTimes(1);
});

it("reports a lost stored file and still processes the next upload", async () => {
  const job = () => ({
    id: crypto.randomUUID(),
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
    input: {
      status: "queued",
      siteId: crypto.randomUUID(),
      uploadId: crypto.randomUUID(),
    },
  });
  const lost = job();
  const next = job();
  const file = { path: "index.html", size: 10, sha256: "a".repeat(64) };
  const manager = {};
  const finished: unknown[] = [];
  stubs.pending.mockResolvedValue([lost, next]);
  stubs.begin.mockResolvedValue(true);
  stubs.inspect.mockReset().mockResolvedValue({
    status: "available",
    upload: {
      processingUntil: new Date(Date.now() + 10_000),
      files: [file],
      missing: [],
    },
  });
  stubs.files.readVerified
    .mockReset()
    .mockRejectedValueOnce(Object.assign(new Error("gone"), { code: "ENOENT" }))
    .mockResolvedValueOnce(Buffer.alloc(10));
  stubs.verify.mockReset().mockResolvedValue("clean");
  stubs.commit
    .mockReset()
    .mockImplementation(async (_actor, _site, _upload, verification) => ({
      status: verification === "clean" ? "stale" : verification,
    }));
  stubs.finish.mockReset().mockImplementation(async (id, execute) => {
    finished.push([id, await execute(manager)]);
    return true;
  });
  stubs.files.stagedUploadIds.mockResolvedValue([]);
  stubs.files.verifiedAccountIds.mockResolvedValue([]);

  const worker = createUploadWorker(
    { manager } as Parameters<typeof createUploadWorker>[0],
    {},
    "fixture",
    { publish: vi.fn(), disconnect: vi.fn() },
  );
  try {
    await worker.sweep();
  } finally {
    worker.close();
  }

  expect(finished).toEqual([
    [lost.id, { status: "failed", result: { status: "files-missing" } }],
    [next.id, { status: "failed", result: { status: "stale" } }],
  ]);
});
