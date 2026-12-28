import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => {
  const database = () => ({
    initialize: vi.fn(),
    destroy: vi.fn(),
    transaction: vi.fn(),
    manager: {},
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
    applyAccount: vi.fn(),
    readSession: vi.fn(),
    disconnect: vi.fn(),
    scopedRestorePreviewTtlSeconds: 900,
    writeScopedRestorePreview: vi.fn(),
    offerScopedRestore: vi.fn(),
    awaitScopedRestoreRequest: vi.fn(),
    markScopedRestoreRunning: vi.fn(),
    endScopedRestoreRun: vi.fn(),
    recordAdminAudit: vi.fn(),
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
    readByDigest = fixtures.readSession;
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
vi.mock("../apps/worker/src/apply-scoped-account", () => ({
  applyScopedAccount: fixtures.applyAccount,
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

const versionTarget = {
  scope: "version",
  accountId: point,
  siteId: loadId,
  versionId: point,
};
const requestId = "7b5781ed-d27c-42a4-b178-24b685bd3575";
const sessionDigest = "d".repeat(64);
const previewSha256 = "e".repeat(64);
const lock = "/state/.operation-project";

function serve(selected: object, change: object = {}) {
  process.argv = [
    ...args.slice(0, 2),
    "/state/project",
    "/ledger",
    "/witness",
    "--serve",
    "/backup",
    "/current",
    "/archived",
  ];
  vi.stubEnv("CODOMAIN_REDIS_HOST", "redis");
  const command = {
    kind: "scoped-restore",
    target: selected,
    backupManifestSha256: manifestSha256,
    previewSha256,
    reason: "Verified scoped restore",
  };
  const request = {
    command,
    authorizationId: loadId,
    requestId,
    adminId: point,
    version: 3,
    sessionDigest,
    ...change,
  };
  fixtures.readFileSync.mockReturnValue(JSON.stringify(selected));
  fixtures.preview.mockResolvedValue({
    target: selected,
    point,
    backupManifestSha256: manifestSha256,
    previewSha256,
    currentAccountPresent: null,
    sites: [],
  });
  fixtures.offerScopedRestore.mockResolvedValue(true);
  fixtures.markScopedRestoreRunning.mockResolvedValue(undefined);
  fixtures.endScopedRestoreRun.mockResolvedValue(undefined);
  fixtures.recordAdminAudit.mockResolvedValue(undefined);
  fixtures.awaitScopedRestoreRequest.mockResolvedValue(JSON.stringify(request));
  fixtures.readSession.mockResolvedValue({ adminId: point, version: 3 });
  return command;
}
const restoring = [fixtures.apply, fixtures.applySite, fixtures.applyAccount];
const expectFailureRecorded = () =>
  expect(fixtures.recordAdminAudit).toHaveBeenCalledExactlyOnceWith(
    fixtures.current.manager,
    expect.objectContaining({
      actor: point,
      action: "restore.version.failed",
      outcome: "failed",
    }),
    requestId,
  );

it("serves one panel request under the fence with the active session", async () => {
  const command = serve(versionTarget);
  fixtures.awaitScopedRestoreRequest.mockImplementation(async () => {
    expect(fixtures.mkdir).not.toHaveBeenCalled();
    expect(fixtures.writeScopedRestorePreview).toHaveBeenCalledOnce();
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining(previewSha256),
    );
    return JSON.stringify({
      command,
      authorizationId: loadId,
      requestId,
      adminId: point,
      version: 3,
      sessionDigest,
    });
  });
  fixtures.apply.mockImplementation(async ({ verifyBoundary }) => {
    await verifyBoundary("active", "isolated");
    return { id: "backup" };
  });
  await execute();
  expect(fixtures.offerScopedRestore).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    previewSha256,
  );
  expect(fixtures.mkdir).toHaveBeenCalledExactlyOnceWith(lock);
  expect(fixtures.apply).toHaveBeenCalledWith(
    expect.objectContaining({
      command,
      authorizationId: loadId,
      requestId,
      actor: { adminId: point, version: 3, sessionDigest },
      backupDirectory: "/backup",
      evidence,
    }),
  );
  expect(fixtures.readSession).toHaveBeenCalledExactlyOnceWith(sessionDigest);
  expect(fixtures.rmdir).toHaveBeenCalledExactlyOnceWith(lock);
  expect(fixtures.markScopedRestoreRunning).toHaveBeenCalledWith(
    expect.anything(),
    { requestId, adminId: point },
  );
  expect(fixtures.endScopedRestoreRun).toHaveBeenCalledOnce();
  expect(fixtures.recordAdminAudit).not.toHaveBeenCalled();
  expect(fixtures.disconnect).toHaveBeenCalledOnce();
  expect(console.log).toHaveBeenLastCalledWith(
    '{"replaced":true,"backup":{"id":"backup"}}',
  );
});

it.each([
  ["another Worker already waits", false, "{}"],
  ["nobody sends a request in time", true, undefined],
  ["the request is malformed", true, "{}"],
])("changes nothing when %s", async (_reason, offered, request) => {
  serve(versionTarget);
  fixtures.offerScopedRestore.mockResolvedValue(offered);
  fixtures.awaitScopedRestoreRequest.mockResolvedValue(request);
  await execute();
  for (const apply of restoring) expect(apply).not.toHaveBeenCalled();
  expect(fixtures.mkdir).not.toHaveBeenCalled();
  expect(fixtures.disconnect).toHaveBeenCalledOnce();
  expect(process.exitCode).toBe(1);
});

it("records a failed run durably before it clears the live state", async () => {
  serve(versionTarget);
  fixtures.apply.mockRejectedValue(new Error("Injected failure"));
  fixtures.endScopedRestoreRun.mockImplementation(async () =>
    expectFailureRecorded(),
  );
  await execute();
  expect(fixtures.endScopedRestoreRun).toHaveBeenCalledOnce();
  expect(fixtures.rmdir).toHaveBeenCalledExactlyOnceWith(lock);
  expect(process.exitCode).toBe(1);
});

it("reports an unrecorded outcome instead of claiming a failure", async () => {
  serve(versionTarget);
  fixtures.apply.mockRejectedValue(new Error("Lost commit response"));
  fixtures.recordAdminAudit.mockRejectedValue(new Error("Duplicate key"));
  await execute();
  expect(console.error).toHaveBeenCalledWith(
    `No failure was recorded for request ${requestId}. Check the audit log for its outcome.`,
  );
  expect(process.exitCode).toBe(1);
});

it("fails without replacing data when the session changed", async () => {
  serve(versionTarget);
  fixtures.readSession.mockResolvedValue({ adminId: point, version: 4 });
  const replaced = vi.fn();
  fixtures.apply.mockImplementation(async ({ verifyBoundary }) => {
    await verifyBoundary("active", "isolated");
    replaced();
  });
  await execute();
  expect(replaced).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(
    "Scoped restore preview could not be verified while running the requested recovery.",
  );
  expectFailureRecorded();
});

it("refuses a command for another scope than the published preview", async () => {
  const command = serve(versionTarget);
  serve(versionTarget, { command: { ...command, target } });
  await execute();
  for (const apply of restoring) expect(apply).not.toHaveBeenCalled();
  expect(fixtures.recordAdminAudit).toHaveBeenCalledWith(
    fixtures.current.manager,
    expect.objectContaining({ outcome: "failed" }),
    requestId,
  );
  expect(process.exitCode).toBe(1);
});

it("keeps the live state fresh while a large scope is running", async () => {
  vi.useFakeTimers();
  try {
    serve(versionTarget);
    fixtures.apply.mockImplementation(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
      return { id: "backup" };
    });
    fixtures.markScopedRestoreRunning
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Redis restarted"));
    await execute();
    expect(fixtures.markScopedRestoreRunning.mock.calls.length).toBeGreaterThan(
      3,
    );
    expect(process.exitCode).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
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

it.each([
  {
    selected: { scope: "site", accountId: point, siteId: loadId },
    chosen: fixtures.applySite,
    other: fixtures.applyAccount,
  },
  {
    selected: target,
    chosen: fixtures.applyAccount,
    other: fixtures.applySite,
  },
])(
  "routes the $selected.scope scope to its own replacement",
  async ({ selected, chosen, other }) => {
    const command = serve(selected);
    chosen.mockResolvedValue({ id: "backup" });
    await execute();
    expect(chosen).toHaveBeenCalledWith(expect.objectContaining({ command }));
    expect(other).not.toHaveBeenCalled();
    expect(fixtures.apply).not.toHaveBeenCalled();
  },
);
