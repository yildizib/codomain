import { afterEach, describe, expect, it, vi } from "vitest";
import { readPort, startHttpProcess } from "../packages/bootstrap/src/http";

afterEach(() => vi.unstubAllEnvs());

function application() {
  return {
    enableShutdownHooks: vi.fn(),
    listen: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    close: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  };
}

describe("HTTP process startup", () => {
  it.each(["", " 80", "0", "65536", "2.5", "-1", "0x50"])(
    "rejects invalid ports: %j",
    (value) => expect(() => readPort(value)).toThrow("PORT must be"),
  );

  it("accepts the maximum TCP port", () => {
    expect(readPort("65535")).toBe(65535);
  });

  it("binds the default port and registers shutdown hooks", async () => {
    vi.stubEnv("PORT", undefined);
    const app = application();
    await startHttpProcess(async () => app, 3001);
    expect(app.enableShutdownHooks).toHaveBeenCalledOnce();
    expect(app.listen).toHaveBeenCalledWith(3001, "0.0.0.0");
    expect(app.close).not.toHaveBeenCalled();
  });

  it("uses the configured port", async () => {
    vi.stubEnv("PORT", "4310");
    const app = application();
    await startHttpProcess(async () => app, 3001);
    expect(app.listen).toHaveBeenCalledWith(4310, "0.0.0.0");
  });

  it("rejects invalid configuration before allocating a server", async () => {
    vi.stubEnv("PORT", "invalid");
    const create = vi.fn();
    await expect(startHttpProcess(create, 3001)).rejects.toThrow(
      "PORT must be",
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("closes the initialized server when binding fails", async () => {
    const app = application();
    const error = new Error("Address unavailable");
    app.listen.mockRejectedValue(error);
    await expect(startHttpProcess(async () => app, 3001)).rejects.toBe(error);
    expect(app.close).toHaveBeenCalledOnce();
  });
});
