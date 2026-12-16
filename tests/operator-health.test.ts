import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { scanWithClamAv } from "../modules/content/dist/composition.js";
import { readOperatorHealth } from "../apps/api/src/operator-health";

vi.mock(
  "../modules/operations/dist/composition.js",
  () => import("../modules/operations/src/infrastructure/critical-jobs"),
);
vi.mock("../modules/content/dist/composition.js", () => ({
  scanWithClamAv: vi.fn(),
}));

it("reports operational counters and dependency degradation without leaking connection errors", async () => {
  const service = {
    count: vi.fn().mockResolvedValue(1),
    countBy: vi
      .fn()
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1),
  };
  const database = {
    manager: { getRepository: () => service },
  } as unknown as Parameters<typeof readOperatorHealth>[0];
  const report = () =>
    readOperatorHealth(
      database,
      async () => {
        throw new Error("private connection details");
      },
      async () => false,
      process.cwd(),
    );
  const ready = await report();
  expect(ready).toMatchObject({
    database: { status: "available" },
    redis: { status: "unavailable" },
    smtpConfiguration: { status: "unconfigured" },
    disk: { freeBytes: expect.any(Number) },
    jobs: { pendingDispatches: 3, processing: 2, uncertain: 1 },
  });
  expect(JSON.stringify(ready)).not.toContain("private connection details");
  service.count.mockRejectedValueOnce(new Error("private database details"));
  await expect(report()).resolves.toMatchObject({
    database: { status: "unavailable" },
    jobs: null,
  });
});

it("reports live service readiness and only accepts an observed backup completion", async () => {
  const directory = await mkdtemp(join(tmpdir(), "codomain-backup-health-"));
  const marker = join(directory, "last-successful-backup");
  const completedAt = new Date(Date.now() - 60_000).toISOString();
  const repository = {
    count: vi.fn().mockResolvedValue(1),
    countBy: vi.fn().mockResolvedValue(0),
  };
  const database = {
    manager: { getRepository: () => repository },
  } as unknown as Parameters<typeof readOperatorHealth>[0];
  const endpoint = new URL("http://localhost");
  let gatewayReady = true;
  const gateway = createServer((request, response) => {
    const ready = request.headers.host === "localhost" && gatewayReady;
    response.writeHead(ready ? 204 : 404).end();
  }).listen(0, "127.0.0.1");
  await once(gateway, "listening");
  const address = gateway.address();
  if (!address || typeof address === "string")
    throw new Error("Gateway fixture has no TCP address.");
  const fetchService = vi
    .fn()
    .mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchService);
  vi.mocked(scanWithClamAv).mockResolvedValue("clean");
  const workerReady = vi.fn().mockResolvedValue(true);
  const report = () =>
    readOperatorHealth(
      database,
      async () => "PONG",
      async () => true,
      directory,
      {
        api: endpoint,
        mcp: endpoint,
        web: endpoint,
        gateway: new URL(`http://127.0.0.1:${address.port}/health`),
        scanner: { host: "scanner", port: 3310 },
        workerReady,
        certificateOrigin: endpoint,
        backupDirectory: directory,
      },
    );
  try {
    expect((await report()).lastSuccessfulBackupAt).toBeNull();
    await writeFile(marker, `${completedAt}\n`);
    expect(await report()).toMatchObject({
      api: { status: "available" },
      mcp: { status: "available" },
      web: { status: "available" },
      gateway: { status: "available" },
      worker: { status: "available" },
      scanner: { status: "available" },
      smtpConfiguration: { status: "available" },
      lastSuccessfulBackupAt: completedAt,
    });
    await writeFile(marker, new Date(Date.now() + 60_000).toISOString());
    workerReady.mockResolvedValueOnce(false);
    gatewayReady = false;
    vi.mocked(scanWithClamAv).mockResolvedValueOnce("unavailable");
    fetchService.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect(await report()).toMatchObject({
      api: { status: "unavailable" },
      gateway: { status: "unavailable" },
      worker: { status: "unavailable" },
      scanner: { status: "unavailable" },
      lastSuccessfulBackupAt: null,
    });
  } finally {
    vi.unstubAllGlobals();
    await new Promise<void>((resolve, reject) =>
      gateway.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(directory, { recursive: true });
  }
});
