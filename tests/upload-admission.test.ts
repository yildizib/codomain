import { expect, it, vi } from "vitest";
import {
  PostgresUploadAdmission,
  pruneExpiredUploads,
  cancelUploadSession,
} from "../modules/content/src/infrastructure/postgres-upload-admission";
import type {
  UploadSessionRow,
  VerifiedBlobRow,
} from "../modules/content/src/infrastructure/upload-schema";

const actor = { accountId: crypto.randomUUID(), tokenId: crypto.randomUUID() };
const siteId = crypto.randomUUID();
const guard = {
  draftId: crypto.randomUUID(),
  leaseId: crypto.randomUUID(),
  workSessionId: crypto.randomUUID(),
  revision: 0,
};
const now = new Date("2026-04-01T00:00:00Z");
const file = { path: "index.html", size: 10, sha256: "a".repeat(64) };
const blob: VerifiedBlobRow = {
  id: crypto.randomUUID(),
  accountId: actor.accountId,
  sha256: file.sha256,
  size: file.size,
};

function fixture() {
  type Manager = ConstructorParameters<typeof PostgresUploadAdmission>[0];
  const state = {
    id: guard.leaseId,
    workSessionId: guard.workSessionId,
    tokenId: actor.tokenId,
    released: false,
    activityExpiresAt: new Date(now.getTime() + 900_000),
    processingOperationId: null,
    processingExpiresAt: null,
  };
  let row: UploadSessionRow | null = null;
  const blobRead = vi.fn().mockResolvedValue([]);
  const references = vi.fn().mockResolvedValue([]);
  const pins = vi.fn();
  const pending = vi.fn().mockResolvedValue([]);
  const insert = vi.fn(async (session: UploadSessionRow) => {
    row = session;
  });
  const update = vi.fn(
    async (_selector: object, change: Partial<UploadSessionRow>) => {
      if (!row) return { affected: 0 };
      row = { ...row, ...change };
      return { affected: 1 };
    },
  );
  const remove = vi.fn();
  const repos: Record<string, object> = {
    SiteDraft: { findOne: async () => ({ id: guard.draftId, revision: 0 }) },
    DraftLease: {
      findOne: async () => state,
      update: async (_selector: object, change: object) =>
        Object.assign(state, change),
    },
    VerifiedBlob: { findBy: blobRead },
    FileReference: { findBy: references },
    UploadBlobPin: { insert: pins },
    UploadSession: {
      findBy: pending,
      insert,
      update,
      findOneBy: async () => row,
      delete: remove,
    },
  };
  const manager = {
    transaction: (action: (transaction: Manager) => unknown) =>
      action(manager as unknown as Manager),
    getRepository: ({ options }: { options: { name: string } }) =>
      repos[options.name],
  } as unknown as Manager;
  const lockCapacity = vi
    .fn()
    .mockResolvedValue({ accountBytes: 100, siteBytes: null });
  const authorize = vi.fn().mockResolvedValue(true);
  const store = new PostgresUploadAdmission(
    manager,
    900,
    { lockCapacity, authorize },
    () => now,
  );
  return {
    store,
    manager,
    refs: references,
    blobRead,
    pins,
    pending,
    insert,
    update,
    remove,
    lockCapacity,
    authorize,
  };
}

it("validates first, reserves missing bytes, and starts processing only for the first correct event", async () => {
  const { store, manager, lockCapacity, authorize, insert, update, remove } =
    fixture();
  expect(
    await store.admit(actor, siteId, guard, [{ ...file, path: "../invalid" }]),
  ).toMatchObject({ status: "invalid-manifest" });
  expect(lockCapacity).not.toHaveBeenCalled();
  expect(
    await store.start(actor, siteId, crypto.randomUUID(), "transfer"),
  ).toEqual({ status: "not-found" });
  authorize.mockResolvedValueOnce(false);
  expect(await store.admit(actor, siteId, guard, [file])).toEqual({
    status: "not-found",
  });
  const outcome = await store.admit(actor, siteId, guard, [file]);
  if (outcome.status !== "admitted") throw new Error("Expected admission");
  const { uploadId } = outcome;
  expect(outcome).toMatchObject({
    missing: [file],
    expiresAt: "2026-04-01T00:05:00.000Z",
  });
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({
      id: uploadId,
      accountReserved: 10,
      siteReserved: 10,
      processingUntil: null,
    }),
  );
  expect(
    await store.start(actor, siteId, uploadId, "commit-without-transfer"),
  ).toEqual({ status: "not-found" });
  update.mockResolvedValueOnce({ affected: 0 });
  expect(await store.start(actor, siteId, uploadId, "transfer")).toEqual({
    status: "stale",
  });
  const processing = {
    status: "processing",
    deadline: new Date("2026-04-01T00:30:00Z"),
  };
  expect(await store.start(actor, siteId, uploadId, "transfer")).toEqual(
    processing,
  );
  expect(await store.start(actor, siteId, uploadId, "transfer")).toEqual(
    processing,
  );
  expect(update).toHaveBeenCalledTimes(2);
  expect(await store.inspect(actor, siteId, uploadId)).toMatchObject({
    status: "available",
    upload: { id: uploadId, processingUntil: processing.deadline },
  });
  expect(
    await cancelUploadSession(
      manager,
      actor,
      siteId,
      uploadId,
      900,
      async () => false,
    ),
  ).toBe(false);
  expect(
    await cancelUploadSession(
      manager,
      actor,
      siteId,
      uploadId,
      900,
      async () => true,
    ),
  ).toBe(true);
  expect(remove).toHaveBeenCalledWith({ ...actor, siteId, id: uploadId });
  await pruneExpiredUploads(manager, now);
  expect(remove).toHaveBeenLastCalledWith({
    expiresAt: expect.objectContaining({ value: now }),
  });
});

it("enforces account upload limits and retains the processing timeout chosen at preflight", async () => {
  const { manager, lockCapacity, authorize, insert } = fixture();
  const policy = {
    fileBytes: 20,
    batchBytes: 40,
    batchFiles: 2,
    processingSeconds: 45,
  };
  const readPolicy = vi.fn().mockImplementation(async () => ({ ...policy }));
  const store = new PostgresUploadAdmission(
    manager,
    900,
    { lockCapacity, authorize, readPolicy },
    () => now,
  );
  expect(
    await store.admit(actor, siteId, guard, [{ ...file, size: 21 }]),
  ).toMatchObject({
    status: "invalid-manifest",
  });
  expect(lockCapacity).not.toHaveBeenCalled();
  const admitted = await store.admit(actor, siteId, guard, [file]);
  if (admitted.status !== "admitted") throw new Error("Expected admission.");
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({ processingSeconds: 45 }),
  );
  policy.processingSeconds = 5;
  policy.fileBytes = 5;
  expect(
    await store.start(actor, siteId, admitted.uploadId, "transfer"),
  ).toEqual({
    status: "processing",
    deadline: new Date(now.getTime() + 45_000),
  });
});

it("counts current and retained references, rejects conflicting known sizes, and pins deduplicated blobs", async () => {
  const { store, refs, blobRead, pins, insert, lockCapacity } = fixture();
  const existing = {
    snapshotId: guard.draftId,
    siteId,
    accountId: actor.accountId,
    path: file.path,
    blobId: blob.id,
  };
  refs.mockResolvedValue([existing]);
  blobRead.mockResolvedValue([blob]);
  expect(
    await store.admit(actor, siteId, guard, [{ ...file, size: 11 }]),
  ).toMatchObject({
    status: "invalid-manifest",
    violations: [{ code: "hash-size-mismatch", path: file.path }],
  });
  const checked = await store.admit(actor, siteId, guard, [file]);
  if (checked.status !== "admitted") throw new Error("Expected admission");
  expect(checked.missing).toEqual([]);
  expect(pins).toHaveBeenCalledWith([
    { uploadId: checked.uploadId, blobId: blob.id },
  ]);
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({ accountReserved: 0, siteReserved: 0 }),
  );
  refs.mockResolvedValue([
    existing,
    { ...existing, snapshotId: crypto.randomUUID() },
  ]);
  blobRead.mockResolvedValueOnce([]).mockResolvedValueOnce([blob]);
  lockCapacity.mockResolvedValueOnce({ accountBytes: 100, siteBytes: 10 });
  expect(
    await store.admit(actor, siteId, guard, [
      { ...file, sha256: "b".repeat(64) },
    ]),
  ).toEqual({
    status: "storage-limit",
    scope: "site",
    limit: 10,
  });
});

it("rejects new uploads when other sessions reserve the last bytes or occupy every slot", async () => {
  const { store, pending, lockCapacity, insert } = fixture();
  lockCapacity.mockResolvedValue({ accountBytes: 15, siteBytes: null });
  const other = {
    siteId,
    expiresAt: new Date(now.getTime() + 5000),
    accountReserved: 6,
    siteReserved: 6,
  };
  pending
    .mockResolvedValueOnce([other])
    .mockResolvedValueOnce(Array(5).fill(other));
  expect(await store.admit(actor, siteId, guard, [file])).toEqual({
    status: "storage-limit",
    scope: "account",
    limit: 15,
  });
  expect(await store.admit(actor, siteId, guard, [file])).toEqual({
    status: "upload-limit",
    retryAfter: 5,
  });
  expect(insert).not.toHaveBeenCalled();
});
