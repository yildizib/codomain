import { afterEach, beforeEach, expect, it, vi } from "vitest";

const prunes = vi.hoisted(() => ({
  pruneRecoveryPoints: vi.fn(),
  pruneScopedRestoreBackups: vi.fn(),
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  defaultRecoveryRetention: { daily: 7, weekly: 4, monthly: 6 },
  ...prunes,
}));

const argv = process.argv;
beforeEach(() => {
  vi.resetModules();
  prunes.pruneRecoveryPoints.mockResolvedValue({
    removedPoints: 1,
    removedObjects: 2,
  });
  prunes.pruneScopedRestoreBackups.mockResolvedValue({
    removedBackups: 3,
    removedObjects: 4,
  });
  process.argv = ["node", "prune", "--destination", "/backups"];
});
afterEach(() => {
  process.argv = argv;
  process.exitCode = undefined;
  vi.restoreAllMocks();
});

it("applies both retention rules in one explicit run", async () => {
  const log = vi.spyOn(console, "log").mockReturnValue();
  await import("../apps/worker/src/prune-recovery-points");
  expect(prunes.pruneRecoveryPoints).toHaveBeenCalledExactlyOnceWith(
    "/backups",
    { daily: 7, weekly: 4, monthly: 6 },
  );
  expect(prunes.pruneScopedRestoreBackups).toHaveBeenCalledExactlyOnceWith(
    "/backups",
    expect.any(Date),
  );
  expect(log.mock.calls.flat()).toEqual([
    "Removed 1 expired recovery points and 2 unreferenced objects.",
    "Removed 3 scoped restore backups older than 30 days and 4 unreferenced objects.",
  ]);
});

it("reports a failed scoped retention run", async () => {
  vi.spyOn(console, "log").mockReturnValue();
  const error = vi.spyOn(console, "error").mockReturnValue();
  prunes.pruneScopedRestoreBackups.mockRejectedValue(new Error("private"));
  await import("../apps/worker/src/prune-recovery-points");
  expect(error.mock.calls).toEqual([["Recovery retention pruning failed."]]);
  expect(process.exitCode).toBe(1);
});
