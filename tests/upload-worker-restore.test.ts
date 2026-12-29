import { createHash } from "node:crypto";
import { mkdtemp, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createUploadWorker } from "../apps/worker/src/upload-worker";
import { PrivateUploadFiles } from "../modules/content/src/composition";

const stubs = vi.hoisted(() => ({
  orphan: vi.fn(),
  existing: vi.fn(),
}));
vi.mock("../modules/content/dist/composition.js", async () => ({
  ...(await import("../modules/content/src/composition")),
  pruneExpiredUploads: vi.fn(),
  uploadSessionExists: vi.fn().mockResolvedValue(false),
  discardOrphanedUploadFiles: stubs.orphan,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  PostgresMcpOperations: class {
    pendingUploadCommits = async () => [];
  },
}));
vi.mock("../modules/usage/dist/composition.js", () => ({
  lockStorageCapacity: vi.fn(),
  lockAccountCapacity: vi.fn(async (_manager, accountId) => {
    // The real upsert violates the account foreign key.
    if (!(await stubs.existing(_manager, accountId)))
      throw new Error("fk_usage_site_capacity_account");
  }),
  lockExistingAccountCapacity: stubs.existing,
}));

const bytes = Buffer.from("restored fixture");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const manager = {};
const database = {
  manager,
  transaction: (execute: (transaction: object) => unknown) => execute(manager),
} as Parameters<typeof createUploadWorker>[0];
let root: string;
let worker: ReturnType<typeof createUploadWorker>;

async function stage(files: PrivateUploadFiles) {
  const id = crypto.randomUUID();
  await files.stage(
    id,
    { size: bytes.length, sha256 },
    (async function* () {
      yield bytes;
    })(),
    AbortSignal.timeout(5000),
  );
  return id;
}

beforeEach(async () => {
  vi.clearAllMocks();
  root = await mkdtemp(join(tmpdir(), "codomain-upload-sweep-"));
  worker = createUploadWorker(
    database,
    { CODOMAIN_UPLOAD_DIRECTORY: root },
    "fixture",
    { publish: vi.fn(), disconnect: vi.fn() },
  );
});
afterEach(async () => {
  worker.close();
  await rm(root, { recursive: true, force: true });
});

it("keeps the staged files of a running restore while removing abandoned ones", async () => {
  const uploads = new PrivateUploadFiles(root);
  const restores = new PrivateUploadFiles(root, "restore-staging");
  const abandonedUpload = await stage(uploads);
  const running = await stage(restores);
  const abandoned = await stage(restores);
  const old = new Date(Date.now() - 25 * 60 * 60_000);
  await utimes(join(root, "restore-staging", abandoned), old, old);

  await worker.sweep();

  expect(await uploads.hasStaged(abandonedUpload, sha256)).toBe(false);
  expect(await restores.stagedUploadIds()).toEqual([running]);
  const accountId = crypto.randomUUID();
  await restores.installVerified(running, accountId, sha256);
  expect(await uploads.hasVerified(accountId, sha256, bytes.length)).toBe(true);
});

it("continues the orphan scan past an account that is not committed yet", async () => {
  const files = new PrivateUploadFiles(root);
  const absent = crypto.randomUUID();
  const present = crypto.randomUUID();
  const staged = await stage(files);
  for (const accountId of [absent, present])
    await files.installVerified(staged, accountId, sha256);
  stubs.existing.mockImplementation(async (_manager, accountId) =>
    accountId === present ? { accountId } : null,
  );

  await worker.sweep();

  expect(stubs.orphan).toHaveBeenCalledExactlyOnceWith(
    manager,
    present,
    [sha256],
    expect.any(Function),
  );
  expect(await files.hasVerified(absent, sha256, bytes.length)).toBe(true);
});
