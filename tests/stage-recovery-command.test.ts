import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { stageRecoveryPoint } = vi.hoisted(() => ({
  stageRecoveryPoint: vi.fn(),
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  stageRecoveryPoint,
}));

const originalArguments = process.argv;
const originalExitCode = process.exitCode;
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.exitCode = undefined;
});
afterEach(() => {
  process.argv = originalArguments;
  process.exitCode = originalExitCode;
  vi.restoreAllMocks();
});

it("passes the selected recovery point to isolated staging and prints the result", async () => {
  process.argv = [
    "node",
    "stage-recovery-point",
    "--source",
    "/backup",
    "--point",
    "fixture",
    "--destination",
    "/staging",
  ];
  stageRecoveryPoint.mockResolvedValueOnce({
    directory: "/staging/new",
    id: "fixture",
  });
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../apps/worker/src/stage-recovery-point");
  expect(stageRecoveryPoint).toHaveBeenCalledExactlyOnceWith(
    "/backup",
    "fixture",
    "/staging",
  );
  expect(output).toHaveBeenCalledExactlyOnceWith(
    '{"directory":"/staging/new","id":"fixture"}',
  );
  expect(process.exitCode).toBeUndefined();
});

it("rejects missing arguments before touching storage", async () => {
  process.argv = ["node", "stage-recovery-point"];
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  await import("../apps/worker/src/stage-recovery-point");
  expect(stageRecoveryPoint).not.toHaveBeenCalled();
  expect(output).toHaveBeenCalledExactlyOnceWith(
    "Recovery staging failed; no target data was replaced.",
  );
  expect(process.exitCode).toBe(1);
});
