import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { database, readReleaseSchema, createWorkerDatabase } = vi.hoisted(() => {
  const database = {
    initialize: vi.fn(),
    destroy: vi.fn(),
  };
  return {
    database,
    readReleaseSchema: vi.fn(),
    createWorkerDatabase: vi.fn(() => database),
  };
});
vi.mock("../apps/worker/src/database", () => ({ createWorkerDatabase }));
vi.mock("../modules/operations/dist/composition.js", () => ({
  readReleaseSchema,
}));

const previousExitCode = process.exitCode;
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.exitCode = undefined;
});
afterEach(() => {
  process.exitCode = previousExitCode;
  vi.restoreAllMocks();
});

it("prints the schema comparison for the deployment gate", async () => {
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  const state = { status: "pending", actual: "applied", required: "expected" };
  readReleaseSchema.mockResolvedValueOnce(state);
  await import("../apps/worker/src/release-schema");
  expect(createWorkerDatabase).toHaveBeenCalledOnce();
  expect(readReleaseSchema).toHaveBeenCalledExactlyOnceWith(database);
  expect(output).toHaveBeenCalledExactlyOnceWith(JSON.stringify(state));
  expect(database.destroy).toHaveBeenCalledOnce();
  expect(process.exitCode).toBeUndefined();
});

it("releases the connection and redacts inspection failures", async () => {
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  readReleaseSchema.mockRejectedValueOnce(new Error("Database details"));
  await import("../apps/worker/src/release-schema");
  expect(output).toHaveBeenCalledExactlyOnceWith(
    "Release schema inspection failed.",
  );
  expect(database.destroy).toHaveBeenCalledOnce();
  expect(process.exitCode).toBe(1);
});
