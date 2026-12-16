import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { database, readReleaseSchema } = vi.hoisted(() => ({
  database: {
    initialize: vi.fn(),
    transaction: vi.fn(),
    destroy: vi.fn(),
  },
  readReleaseSchema: vi.fn(),
}));
vi.mock("../apps/worker/src/database", () => ({
  createWorkerDatabase: () => database,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  readReleaseSchema,
}));

const previousExitCode = process.exitCode;
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  process.exitCode = undefined;
});
afterEach(() => {
  process.exitCode = previousExitCode;
  vi.restoreAllMocks();
});

it("retires both types of private link in one transaction", async () => {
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

  await import("../apps/worker/src/invalidate-restored-links");

  expect(database.transaction).toHaveBeenCalledOnce();
  expect(draft.update).toHaveBeenCalledExactlyOnceWith(
    { activeSiteId: expect.objectContaining({ type: "not" }) },
    { activeSiteId: null },
  );
  expect(versions.update).toHaveBeenCalledExactlyOnceWith(
    { previewRevoked: false },
    { previewRevoked: true },
  );
  expect(database.destroy).toHaveBeenCalledOnce();
  expect(process.exitCode).toBeUndefined();
});

it("leaves an incompatible schema unchanged and fails the restore step", async () => {
  readReleaseSchema.mockResolvedValueOnce({ status: "incompatible" });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});

  await import("../apps/worker/src/invalidate-restored-links");

  expect(database.transaction).not.toHaveBeenCalled();
  expect(database.destroy).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledExactlyOnceWith(
    "Restored private link invalidation failed; keep ingress closed.",
  );
  expect(process.exitCode).toBe(1);
});
