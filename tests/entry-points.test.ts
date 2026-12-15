import { afterEach, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({
  create: vi.fn(),
  createApplicationContext: vi.fn(),
  startHttpProcess: vi.fn(),
}));

vi.mock("@nestjs/core", () => ({ NestFactory: runtime }));
vi.mock("@codomain/bootstrap", () => ({
  startHttpProcess: runtime.startHttpProcess,
}));

afterEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

it.each([
  ["API", 3001, () => import("../apps/api/src/main")],
  ["MCP", 3002, () => import("../apps/mcp/src/main")],
] as const)(
  "wires %s to its own HTTP entry point",
  async (_name, port, load) => {
    runtime.startHttpProcess.mockImplementation(
      async (create: () => Promise<unknown>) => {
        await create();
      },
    );
    runtime.create.mockResolvedValue({
      use: vi.fn(),
      useGlobalFilters: vi.fn(),
    });
    await load();
    expect(runtime.startHttpProcess).toHaveBeenCalledWith(
      expect.any(Function),
      port,
    );
    expect(runtime.create).toHaveBeenCalledOnce();
  },
);

it.each([
  ["API", () => import("../apps/api/src/main")],
  ["MCP", () => import("../apps/mcp/src/main")],
] as const)(
  "reports a failed %s startup without exposing details",
  async (name, load) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    runtime.startHttpProcess.mockRejectedValue(
      new Error("private failure detail"),
    );
    await load();
    expect(log).toHaveBeenCalledExactlyOnceWith(`${name} startup failed.`);
    expect(process.exitCode).toBe(1);
  },
);

it("starts a standalone Worker context and enables its shutdown hooks", async () => {
  const enableShutdownHooks = vi.fn();
  runtime.createApplicationContext.mockResolvedValue({ enableShutdownHooks });
  await import("../apps/worker/src/main");
  expect(runtime.createApplicationContext).toHaveBeenCalledOnce();
  expect(enableShutdownHooks).toHaveBeenCalledOnce();
});

it("reports a failed Worker startup without exposing details", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  runtime.createApplicationContext.mockRejectedValue(
    new Error("private failure detail"),
  );
  await import("../apps/worker/src/main");
  await vi.waitFor(() =>
    expect(log).toHaveBeenCalledExactlyOnceWith("Worker startup failed."),
  );
  expect(process.exitCode).toBe(1);
});
