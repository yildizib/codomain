import { expect, it, vi } from "vitest";
import {
  discardOrphanedUploadFiles,
  PostgresUploadCommit,
} from "../modules/content/src/infrastructure/postgres-upload-commit";
import type {
  UploadSessionRow,
  VerifiedBlobRow,
} from "../modules/content/src/infrastructure/upload-schema";
import { quoteUploadStorage } from "../modules/content/src/infrastructure/upload-storage-quote";

vi.mock("../modules/content/src/infrastructure/upload-storage-quote", () => ({
  quoteUploadStorage: vi.fn(),
}));

function fixture() {
  type Manager = ConstructorParameters<typeof PostgresUploadCommit>[0];
  const accountId = crypto.randomUUID();
  const tokenId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const first = { path: "index.html", size: 10, sha256: "a".repeat(64) };
  const second = { path: "notes.txt", size: 5, sha256: "b".repeat(64) };
  const upload: UploadSessionRow = {
    id: crypto.randomUUID(),
    accountId,
    tokenId,
    siteId,
    draftId: crypto.randomUUID(),
    leaseId: crypto.randomUUID(),
    workSessionId: crypto.randomUUID(),
    revision: 0,
    files: [first, second],
    missing: [second],
    accountReserved: 5,
    siteReserved: 5,
    accountLimit: 100,
    siteLimit: 50,
    expiresAt: new Date(Date.now() + 15_000),
    processingUntil: new Date(Date.now() + 15_000),
  };
  const stored = {
    id: crypto.randomUUID(),
    accountId,
    sha256: first.sha256,
    size: first.size,
  };
  const insertBlob = vi.fn();
  const upsertReference = vi.fn();
  const discard = vi.fn();
  const findUpload = vi.fn().mockResolvedValue(upload);
  const findBlobs = vi.fn().mockResolvedValue([stored]);
  const listPending = vi
    .fn()
    .mockResolvedValue([upload, { ...upload, id: crypto.randomUUID() }]);
  const updateRevision = vi.fn().mockResolvedValue({ affected: 1 });
  const updateLease = vi.fn();
  const repositories: Record<string, unknown> = {
    SiteDraft: {
      findOne: async () => ({ id: upload.draftId, revision: 0 }),
      increment: updateRevision,
    },
    DraftLease: {
      findOne: async () => ({
        id: upload.leaseId,
        workSessionId: upload.workSessionId,
        tokenId,
        activityExpiresAt: upload.expiresAt,
        processingExpiresAt: upload.processingUntil,
        processingOperationId: upload.id,
        released: false,
      }),
      update: updateLease,
    },
    UploadSession: {
      findOneBy: findUpload,
      findBy: listPending,
      delete: discard,
    },
    VerifiedBlob: { findBy: findBlobs, insert: insertBlob },
    FileReference: { upsert: upsertReference },
  };
  const manager = {
    transaction: (action: (transaction: Manager) => unknown) =>
      action(manager as unknown as Manager),
    getRepository: ({ options }: { options: { name: string } }) =>
      repositories[options.name],
  } as unknown as Manager;
  const installVerified = vi.fn();
  const authorize = vi.fn().mockResolvedValue(true);
  vi.mocked(quoteUploadStorage).mockResolvedValue({
    growth: { account: 5, site: 5 },
    accountUsed: 20,
    siteUsed: 10,
    beforeCount: 1,
    afterCount: 2,
  });
  const store = new PostgresUploadCommit(
    manager,
    900,
    { lockCapacity: vi.fn(), authorize },
    { installVerified },
  );
  return {
    finish: (status: Parameters<typeof store.finish>[3]) =>
      store.finish({ accountId, tokenId }, siteId, upload.id, status),
    upload,
    stored,
    manager,
    findBlobs,
    installVerified,
    upsertReference,
    insertBlob,
    discard,
    updateRevision,
    updateLease,
    findUpload,
    authorize,
  };
}

it("installs new verified bytes and commits every reference together with the revision", async () => {
  const fixtureData = fixture();
  const {
    upload,
    stored,
    manager,
    installVerified,
    upsertReference,
    insertBlob,
    discard,
    updateRevision,
  } = fixtureData;
  const fresh = upload.files[1]!;
  expect(await fixtureData.finish("clean")).toEqual({
    status: "committed",
    draftId: upload.draftId,
    revision: 1,
  });
  expect(installVerified).toHaveBeenCalledExactlyOnceWith(
    upload.id,
    upload.accountId,
    fresh.sha256,
  );
  const added = insertBlob.mock.calls[0]?.[0] as VerifiedBlobRow;
  expect(upsertReference).toHaveBeenCalledWith(
    [
      expect.objectContaining({ path: "index.html", blobId: stored.id }),
      expect.objectContaining({ path: "notes.txt", blobId: added.id }),
    ],
    { conflictPaths: ["snapshotId", "path"] },
  );
  expect(updateRevision).toHaveBeenCalledWith(
    { id: upload.draftId, revision: 0 },
    "revision",
    1,
  );
  expect(discard).toHaveBeenCalledTimes(1);
  const remove = vi.fn();
  await discardOrphanedUploadFiles(
    manager,
    upload.accountId,
    [stored.sha256, fresh.sha256],
    remove,
  );
  expect(remove).toHaveBeenCalledExactlyOnceWith(fresh.sha256);
});

it("rechecks scope limits and rejects an infected upload before its commit callback", async () => {
  const fixtureData = fixture();
  const {
    discard,
    installVerified,
    updateLease,
    upsertReference,
    updateRevision,
  } = fixtureData;
  vi.mocked(quoteUploadStorage).mockResolvedValueOnce({
    growth: { account: 5, site: 5 },
    accountUsed: 20,
    siteUsed: 45,
    beforeCount: 1,
    afterCount: 2,
  });
  expect(await fixtureData.finish("clean")).toEqual({
    status: "storage-limit",
  });
  expect(installVerified).not.toHaveBeenCalled();
  expect(upsertReference).not.toHaveBeenCalled();
  expect(discard).toHaveBeenCalledTimes(1);
  updateRevision.mockClear();
  expect(await fixtureData.finish("infected")).toEqual({ status: "infected" });
  expect(updateRevision).not.toHaveBeenCalled();
  expect(updateLease).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ processingOperationId: null }),
  );
});

it("does not run the reference mutation for stale or revoked work", async () => {
  const fixtureData = fixture();
  fixtureData.findUpload.mockResolvedValueOnce(null);
  expect(await fixtureData.finish("clean")).toEqual({ status: "stale" });
  fixtureData.authorize.mockResolvedValue(false);
  expect(await fixtureData.finish("clean")).toEqual({ status: "not-found" });
  expect(fixtureData.updateRevision).not.toHaveBeenCalled();
  expect(fixtureData.installVerified).not.toHaveBeenCalled();
});
