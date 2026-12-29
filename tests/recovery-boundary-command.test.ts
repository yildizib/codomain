import { afterEach, beforeEach, expect, it, vi } from "vitest";

const {
  database,
  readVerifiedRecoveryRecords,
  readReleaseSchema,
  verifyRestoredLedgerContinuity,
  floor,
  marks,
  retired,
  owner,
  readFile,
} = vi.hoisted(() => ({
  database: { initialize: vi.fn(), transaction: vi.fn(), destroy: vi.fn() },
  readVerifiedRecoveryRecords: vi.fn(),
  readReleaseSchema: vi.fn(),
  verifyRestoredLedgerContinuity: vi.fn(),
  floor: vi.fn(),
  marks: vi.fn(),
  retired: vi.fn(),
  owner: vi.fn(),
  readFile: vi.fn(),
}));
vi.mock("node:fs/promises", async (load) => ({
  ...(await load<typeof import("node:fs/promises")>()),
  readFile,
}));
vi.mock("../apps/worker/src/database", () => ({
  createWorkerDatabase: () => database,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  readVerifiedRecoveryRecords,
  readReleaseSchema,
  verifyRestoredLedgerContinuity,
}));
vi.mock("../modules/publishing/dist/composition.js", () => ({
  preserveVersionHighWaterMark: floor,
  readVersionHighWaterMarks: marks,
  listRetiredVersionCounters: retired,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  readSiteAccountId: owner,
}));

const previousArguments = process.argv;
const previousExitCode = process.exitCode;
const sha256 = "a".repeat(64);
const siteId = "87086131-6ff2-48e0-99d9-3ebc358143ef";
const accountId = "70b86131-6ff2-48e0-99d9-3ebc358143ef";
const manager = {};
const source = {
  ledgerSha256: sha256,
  sites: [{ siteId, accountId, floor: 19 }],
};

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  process.exitCode = undefined;
  process.argv = [
    "node",
    "recovery-boundary",
    "apply",
    "/ledger",
    "/witness",
    sha256,
  ];
  database.transaction.mockImplementation(
    (execute: (transaction: typeof manager) => Promise<unknown>) =>
      execute(manager),
  );
  readVerifiedRecoveryRecords.mockResolvedValue({
    checkpoint: { sha256 },
    records: [],
  });
  readReleaseSchema.mockResolvedValue({ status: "current" });
  owner.mockResolvedValue(accountId);
  readFile.mockResolvedValue(JSON.stringify(source));
});
afterEach(() => {
  process.argv = previousArguments;
  process.exitCode = previousExitCode;
  vi.restoreAllMocks();
});

it("captures the previous target's independently verified, owned version counters", async () => {
  process.argv[2] = "capture";
  const removed = "97086131-6ff2-48e0-99d9-3ebc358143ef";
  marks.mockResolvedValue(new Map([[siteId, 19]]));
  retired.mockResolvedValue([
    { siteId: removed, accountId, lastVersionNumber: 10 },
  ]);
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../apps/worker/src/recovery-boundary");
  expect(verifyRestoredLedgerContinuity).toHaveBeenCalledExactlyOnceWith(
    manager,
    [],
  );
  expect(output).toHaveBeenCalledExactlyOnceWith(
    JSON.stringify({
      ...source,
      sites: [...source.sites, { siteId: removed, accountId, floor: 10 }],
    }),
  );
  expect(floor).not.toHaveBeenCalled();
});

it("reconciles the candidate only when its ledger and ownership match the captured source", async () => {
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../apps/worker/src/recovery-boundary");
  expect(floor).toHaveBeenCalledExactlyOnceWith(manager, siteId, 19);
  expect(output).toHaveBeenCalledExactlyOnceWith(
    JSON.stringify({ ledgerSha256: sha256 }),
  );
});

it.each([
  { source: { ledgerSha256: "b".repeat(64), sites: [] }, owner: accountId },
  {
    source: { ...source, sites: [{ siteId, accountId, floor: -1 }] },
    owner: accountId,
  },
  { source, owner: siteId },
])(
  "rejects conflicting or malformed evidence and releases the connection",
  async (fixture) => {
    readFile.mockResolvedValue(JSON.stringify(fixture.source));
    owner.mockResolvedValue(fixture.owner);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await import("../apps/worker/src/recovery-boundary");
    expect(floor).not.toHaveBeenCalled();
    expect(database.destroy).toHaveBeenCalledOnce();
    expect(process.exitCode).toBe(1);
  },
);

it("fails before connecting if the independent ledger advanced after the load", async () => {
  process.argv[5] = "b".repeat(64);
  vi.spyOn(console, "error").mockImplementation(() => {});
  await import("../apps/worker/src/recovery-boundary");
  expect(database.initialize).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});

it("refuses to switch while independent changes appear to be in the target clock's future", async () => {
  readVerifiedRecoveryRecords.mockResolvedValue({
    checkpoint: { sha256 },
    records: [{ data: { at: "2999-01-01T00:00:00.000Z" } }],
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  await import("../apps/worker/src/recovery-boundary");
  expect(database.initialize).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});
