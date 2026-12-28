import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => {
  const database = () => ({
    initialize: vi.fn(),
    destroy: vi.fn(),
    transaction: vi.fn(),
  });
  return {
    readFile: vi.fn(),
    readFileSync: vi.fn(),
    lstat: vi.fn(),
    mkdir: vi.fn(),
    rmdir: vi.fn(),
    current: database(),
    archive: database(),
    createWorkerDatabase: vi.fn(),
    readReleaseSchema: vi.fn(),
    hasVerifiedRestoreLoad: vi.fn(),
    readVerifiedRecoveryRecords: vi.fn(),
    verifyRestoredLedgerContinuity: vi.fn(),
    preview: vi.fn(),
    apply: vi.fn(),
    applySite: vi.fn(),
    readSession: vi.fn(),
    disconnect: vi.fn(),
  };
});
vi.mock("node:fs", async (original) => ({
  ...(await original<typeof import("node:fs")>()),
  readFileSync: fixtures.readFileSync,
}));
vi.mock("node:fs/promises", () => ({
  readFile: fixtures.readFile,
  lstat: fixtures.lstat,
  mkdir: fixtures.mkdir,
  rmdir: fixtures.rmdir,
}));
vi.mock("../apps/worker/node_modules/ioredis/built/index.js", () => ({
  Redis: class {
    disconnect = fixtures.disconnect;
  },
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  RedisAdminSessions: class {
    read = fixtures.readSession;
  },
}));
vi.mock("../apps/worker/src/database", () => fixtures);
vi.mock("../modules/operations/dist/composition.js", () => fixtures);
vi.mock("../apps/worker/src/scoped-restore-preview", () => ({
  previewScopedRestore: fixtures.preview,
}));
vi.mock("../apps/worker/src/apply-scoped-version", () => ({
  applyScopedVersion: fixtures.apply,
}));
vi.mock("../apps/worker/src/apply-scoped-site", () => ({
  applyScopedSite: fixtures.applySite,
}));

const args = process.argv;
const originalExit = process.exitCode;
const point = "89caf3f3-64bc-439d-a0e2-4605254ac062";
const target = { scope: "account", accountId: point };
const manifestSha256 = "a".repeat(64);
const ledgerSha256 = "b".repeat(64);
const evidence = { point, manifestSha256, ledgerSha256 };
const loadId = "8c6bd28c-dff6-44d4-975e-5d3ec143a577";
const receipt = { ...evidence, loadId };
const records = [{ name: "protected-record.json" }];
const execute = () => import("../apps/worker/src/preview-scoped-restore");

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  process.exitCode = undefined;
  process.argv = [...args.slice(0, 2), "/state", "/ledger", "/witness"];
  vi.stubEnv("CODOMAIN_DB_HOST", "current-db");
  vi.stubEnv("CODOMAIN_SCOPED_RESTORE_SOURCE_HOST", "isolated-db");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  fixtures.lstat.mockRejectedValue(
    Object.assign(new Error("Missing"), { code: "ENOENT" }),
  );
  fixtures.readFileSync.mockReturnValue(JSON.stringify(target));
  fixtures.readFile
    .mockResolvedValueOnce(JSON.stringify(receipt))
    .mockResolvedValue(JSON.stringify({ id: point, manifestSha256 }));
  fixtures.readVerifiedRecoveryRecords.mockResolvedValue({
    checkpoint: { sha256: ledgerSha256 },
    records,
  });
  fixtures.createWorkerDatabase
    .mockReturnValueOnce(fixtures.current)
    .mockReturnValueOnce(fixtures.archive);
  fixtures.readReleaseSchema.mockResolvedValue({ status: "current" });
  fixtures.hasVerifiedRestoreLoad.mockImplementation(
    async (manager) => manager === "isolated",
  );
  fixtures.current.transaction.mockImplementation(
    async (_isolation, operation) => operation("active"),
  );
  fixtures.archive.transaction.mockImplementation(
    async (_isolation, operation) => operation("isolated"),
  );
  fixtures.preview.mockResolvedValue({ previewSha256: "example" });
});

afterEach(() => {
  process.argv = args;
  process.exitCode = originalExit;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("publishes a preview only after checking the reconciled ledger against both databases", async () => {
  await execute();
  expect(fixtures.current.transaction).toHaveBeenCalledWith(
    "REPEATABLE READ",
    expect.any(Function),
  );
  expect(fixtures.archive.transaction).toHaveBeenCalledWith(
    "REPEATABLE READ",
    expect.any(Function),
  );
  expect(fixtures.verifyRestoredLedgerContinuity.mock.calls).toEqual([
    ["active", records],
    ["isolated", records],
  ]);
  expect(fixtures.preview).toHaveBeenCalledWith(
    "active",
    "isolated",
    target,
    evidence,
    expect.any(Date),
  );
  expect(fixtures.readVerifiedRecoveryRecords.mock.calls).toEqual([
    ["/ledger", "/witness"],
    ["/ledger", "/witness"],
  ]);
  expect(console.log).toHaveBeenCalledWith('{"previewSha256":"example"}');
  expect(fixtures.current.destroy).toHaveBeenCalledOnce();
  expect(fixtures.archive.destroy).toHaveBeenCalledOnce();
});

it("does not output a preview when the independent ledger advances mid-read", async () => {
  fixtures.readVerifiedRecoveryRecords
    .mockResolvedValueOnce({ checkpoint: { sha256: ledgerSha256 }, records })
    .mockResolvedValueOnce({ checkpoint: { sha256: "c".repeat(64) }, records });
  await execute();
  expect(fixtures.preview).toHaveBeenCalledOnce();
  expect(console.log).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
  expect(fixtures.current.destroy).toHaveBeenCalledOnce();
  expect(fixtures.archive.destroy).toHaveBeenCalledOnce();
});

it("rejects a mismatched fence before connecting", async () => {
  fixtures.readFile
    .mockReset()
    .mockResolvedValueOnce(JSON.stringify(receipt))
    .mockResolvedValueOnce(
      JSON.stringify({ id: point, manifestSha256: ledgerSha256 }),
    );
  await execute();
  expect(fixtures.createWorkerDatabase).not.toHaveBeenCalled();
  expect(console.log).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(
    "Scoped restore preview could not be verified while checking the isolated restore fence.",
  );
  expect(process.exitCode).toBe(1);
});

it("locks the fenced source and checks the active session at version replacement", async () => {
  process.argv = [
    ...args.slice(0, 2),
    "/state/project",
    "/ledger",
    "/witness",
    "--apply",
    "/backup",
    "/current",
    "/archived",
  ];
  const sessionToken = "s".repeat(43);
  const command = {
    kind: "scoped-restore",
    target: {
      scope: "version",
      accountId: point,
      siteId: loadId,
      versionId: point,
    },
    backupManifestSha256: manifestSha256,
    previewSha256: manifestSha256,
    reason: "Verified version restore",
  };
  fixtures.readFileSync.mockReturnValue(
    JSON.stringify({ command, authorizationId: loadId, sessionToken }),
  );
  fixtures.readSession.mockResolvedValue({ adminId: point, version: 3 });
  fixtures.apply.mockImplementation(async ({ verifyBoundary }) => {
    await verifyBoundary("active", "isolated");
    return { id: "backup" };
  });
  vi.stubEnv("CODOMAIN_REDIS_HOST", "redis");
  await execute();
  expect(fixtures.mkdir).toHaveBeenCalledExactlyOnceWith(
    "/state/.operation-project",
  );
  expect(fixtures.apply).toHaveBeenCalledWith(
    expect.objectContaining({
      command,
      authorizationId: loadId,
      actor: { adminId: point, version: 3, token: sessionToken },
      backupDirectory: "/backup",
      evidence,
    }),
  );
  expect(fixtures.readSession).toHaveBeenCalledTimes(2);
  expect(fixtures.rmdir).toHaveBeenCalledExactlyOnceWith(
    "/state/.operation-project",
  );
  expect(fixtures.disconnect).toHaveBeenCalledOnce();
  expect(console.log).toHaveBeenCalledWith(
    '{"replaced":true,"backup":{"id":"backup"}}',
  );
});

it("rejects using the same endpoint for current and archived data", async () => {
  vi.stubEnv("CODOMAIN_SCOPED_RESTORE_SOURCE_HOST", "current-db");
  await execute();
  expect(fixtures.current.initialize).not.toHaveBeenCalled();
  expect(console.log).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});

it("refuses a different database even when its schema and ledger are compatible", async () => {
  fixtures.hasVerifiedRestoreLoad.mockResolvedValue(false);
  await execute();
  expect(fixtures.hasVerifiedRestoreLoad).toHaveBeenCalledWith(
    "isolated",
    loadId,
    point,
    manifestSha256,
  );
  expect(fixtures.preview).not.toHaveBeenCalled();
  expect(console.log).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});

it("does not use a load that may already have admitted public traffic", async () => {
  fixtures.lstat.mockResolvedValue({});
  await execute();
  expect(fixtures.lstat).toHaveBeenCalledWith("/state/admission-started");
  expect(fixtures.preview).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});

it("routes a site to its own replacement and refuses an account until it is supported", async () => {
  process.argv = [
    ...args.slice(0, 2),
    "/state/project",
    "/ledger",
    "/witness",
    "--apply",
    "/backup",
    "/current",
    "/archived",
  ];
  const command = {
    kind: "scoped-restore",
    target: { scope: "site", accountId: point, siteId: loadId },
    backupManifestSha256: manifestSha256,
    previewSha256: manifestSha256,
    reason: "Verified site restore",
  };
  const input = { authorizationId: loadId, sessionToken: "s".repeat(43) };
  fixtures.readFileSync.mockReturnValue(JSON.stringify({ ...input, command }));
  fixtures.readSession.mockResolvedValue({ adminId: point, version: 3 });
  fixtures.applySite.mockResolvedValue({ id: "backup" });
  vi.stubEnv("CODOMAIN_REDIS_HOST", "redis");
  await execute();
  expect(fixtures.applySite).toHaveBeenCalledWith(
    expect.objectContaining({ command }),
  );
  expect(fixtures.apply).not.toHaveBeenCalled();
  expect(console.log).toHaveBeenCalledWith(
    JSON.stringify({ replaced: true, backup: { id: "backup" } }),
  );

  vi.resetModules();
  fixtures.createWorkerDatabase.mockClear();
  fixtures.readFile
    .mockReset()
    .mockResolvedValueOnce(JSON.stringify(receipt))
    .mockResolvedValue(JSON.stringify({ id: point, manifestSha256 }));
  fixtures.readFileSync.mockReturnValue(
    JSON.stringify({ ...input, command: { ...command, target } }),
  );
  await execute();
  expect(fixtures.createWorkerDatabase).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});
