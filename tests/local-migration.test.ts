import { afterEach, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({
  initialize: vi.fn<() => Promise<void>>(),
  runMigrations: vi.fn<() => Promise<void>>(),
  destroy: vi.fn<() => Promise<void>>(),
}));

vi.mock("../modules/operations/src/infrastructure/database", () => ({
  createLocalDataSource: () => database,
}));

afterEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

it("runs TypeORM migrations and disconnects", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../modules/operations/src/infrastructure/migrate");
  await vi.waitFor(() =>
    expect(log).toHaveBeenCalledWith("TypeORM migration check completed."),
  );
  expect(database.initialize).toHaveBeenCalledBefore(database.runMigrations);
  expect(database.runMigrations).toHaveBeenCalledBefore(database.destroy);
});

it("disconnects and redacts migration errors", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  database.runMigrations.mockRejectedValue(
    new Error("private connection detail"),
  );
  await import("../modules/operations/src/infrastructure/migrate");
  await vi.waitFor(() =>
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Local database migration failed.",
    ),
  );
  expect(database.destroy).toHaveBeenCalledOnce();
  expect(process.exitCode).toBe(1);
});
