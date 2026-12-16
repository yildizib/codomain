import { afterEach, beforeEach, expect, it, vi } from "vitest";

const {
  database,
  readReleaseSchema,
  readVerifiedRecoveryRecords,
  reconcileRestoredIdentity,
} = vi.hoisted(() => ({
  database: {
    initialize: vi.fn(),
    transaction: vi.fn(),
    destroy: vi.fn(),
  },
  readReleaseSchema: vi.fn(),
  readVerifiedRecoveryRecords: vi.fn(),
  reconcileRestoredIdentity: vi.fn(),
}));
vi.mock("../apps/worker/src/database", () => ({
  createWorkerDatabase: () => database,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  readReleaseSchema,
  readVerifiedRecoveryRecords,
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  reconcileRestoredIdentity,
}));

const previousExitCode = process.exitCode;
const previousArguments = process.argv;
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  process.exitCode = undefined;
  process.argv = ["node", "reconcile-restored-access", "/ledger", "/witness"];
  readVerifiedRecoveryRecords.mockResolvedValue({
    records: [],
    checkpoint: { sha256: "a".repeat(64) },
  });
});
afterEach(() => {
  process.exitCode = previousExitCode;
  process.argv = previousArguments;
  vi.restoreAllMocks();
});

it("retires both types of private link in one transaction", async () => {
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  readReleaseSchema.mockResolvedValueOnce({ status: "current" });
  const draft = { update: vi.fn() };
  const versions = { update: vi.fn() };
  const getRepository = vi
    .fn()
    .mockReturnValueOnce(draft)
    .mockReturnValueOnce(versions);
  database.transaction.mockImplementationOnce(
    (
      operation: (manager: {
        getRepository: typeof getRepository;
      }) => Promise<void>,
    ) => operation({ getRepository }),
  );

  await import("../apps/worker/src/reconcile-restored-access");

  expect(readVerifiedRecoveryRecords).toHaveBeenCalledExactlyOnceWith(
    "/ledger",
    "/witness",
  );
  expect(database.transaction).toHaveBeenCalledOnce();
  expect(reconcileRestoredIdentity).toHaveBeenCalledExactlyOnceWith(
    { getRepository },
    [],
  );
  expect(draft.update).toHaveBeenCalledExactlyOnceWith(
    { activeSiteId: expect.objectContaining({ type: "not" }) },
    { activeSiteId: null },
  );
  expect(versions.update).toHaveBeenCalledExactlyOnceWith(
    { previewRevoked: false },
    { previewRevoked: true },
  );
  expect(database.destroy).toHaveBeenCalledOnce();
  expect(output).toHaveBeenCalledExactlyOnceWith(
    JSON.stringify({ ledgerSha256: "a".repeat(64) }),
  );
  expect(process.exitCode).toBeUndefined();
});

it("leaves an incompatible schema unchanged and fails the restore step", async () => {
  readReleaseSchema.mockResolvedValueOnce({ status: "incompatible" });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});

  await import("../apps/worker/src/reconcile-restored-access");

  expect(database.transaction).not.toHaveBeenCalled();
  expect(database.destroy).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledExactlyOnceWith(
    "Restored access reconciliation failed; keep ingress closed.",
  );
  expect(process.exitCode).toBe(1);
});

it("refuses to connect when the independent ledger and witness disagree", async () => {
  readVerifiedRecoveryRecords.mockRejectedValueOnce(
    new Error("unequal copies"),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});

  await import("../apps/worker/src/reconcile-restored-access");

  expect(database.initialize).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});
