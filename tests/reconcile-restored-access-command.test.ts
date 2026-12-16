import { afterEach, beforeEach, expect, it, vi } from "vitest";

const {
  database,
  readReleaseSchema,
  readVerifiedRecoveryRecords,
  reconcileRestoredIdentity,
  verifyRestoredLedgerContinuity,
} = vi.hoisted(() => ({
  database: {
    initialize: vi.fn(),
    transaction: vi.fn(),
    destroy: vi.fn(),
  },
  readReleaseSchema: vi.fn(),
  readVerifiedRecoveryRecords: vi.fn(),
  reconcileRestoredIdentity: vi.fn(),
  verifyRestoredLedgerContinuity: vi.fn(),
}));
vi.mock("../apps/worker/src/database", () => ({
  createWorkerDatabase: () => database,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  readReleaseSchema,
  readVerifiedRecoveryRecords,
  verifyRestoredLedgerContinuity,
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  reconcileRestoredIdentity,
}));

const previousExitCode = process.exitCode;
const previousArguments = process.argv;
const schema = "b".repeat(64);
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  process.exitCode = undefined;
  process.argv = [
    "node",
    "reconcile-restored-access",
    "/ledger",
    "/witness",
    schema,
  ];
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
  readReleaseSchema.mockResolvedValueOnce({
    status: "current",
    actual: schema,
  });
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

it.each([
  { status: "incompatible", actual: schema },
  { status: "current", actual: "c".repeat(64) },
])("leaves an incompatible or unbound schema unchanged", async (restored) => {
  readReleaseSchema.mockResolvedValueOnce(restored);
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

it("does not change identity or links if the restored database records a gap in independent protection", async () => {
  const manager = { getRepository: vi.fn() };
  readReleaseSchema.mockResolvedValueOnce({
    status: "current",
    actual: schema,
  });
  database.transaction.mockImplementationOnce(
    (operation: (transaction: typeof manager) => Promise<void>) =>
      operation(manager),
  );
  verifyRestoredLedgerContinuity.mockRejectedValueOnce(
    new Error("missing change"),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});

  await import("../apps/worker/src/reconcile-restored-access");

  expect(verifyRestoredLedgerContinuity).toHaveBeenCalledExactlyOnceWith(
    manager,
    [],
  );
  expect(reconcileRestoredIdentity).not.toHaveBeenCalled();
  expect(manager.getRepository).not.toHaveBeenCalled();
  expect(database.destroy).toHaveBeenCalledOnce();
  expect(process.exitCode).toBe(1);
});
