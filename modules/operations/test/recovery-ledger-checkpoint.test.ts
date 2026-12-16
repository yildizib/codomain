import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  readRecoveryLedgerCheckpoint,
  readVerifiedRecoveryRecords,
  verifyRecoveryLedgerCopies,
} from "../src/infrastructure/recovery-ledger-checkpoint";
import { withRecoveryLedgerCopies } from "../src/infrastructure/recovery-ledger-copies";

const { withRecoveryNfsMount } = vi.hoisted(() => ({
  withRecoveryNfsMount:
    vi.fn<
      (
        directory: string,
        read: (path: string) => Promise<unknown>,
      ) => Promise<unknown>
    >(),
}));
vi.mock("../src/infrastructure/recovery-mount", () => ({
  withRecoveryNfsMount,
}));

let directory: string;
const site = "site-70b86131-6ff2-48e0-99d9-3ebc358143ef.json";
const revoked =
  "customer-session-revocation-97086131-6ff2-48e0-99d9-3ebc358143ef.json";

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "codomain-ledger-checkpoint-"));
  withRecoveryNfsMount.mockImplementation((path, read) => read(path));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
  vi.resetAllMocks();
});

it("verifies the independently retained fingerprint and detects the lost ledger tail", async () => {
  await writeFile(join(directory, site), '{"kind":"site"}');
  await writeFile(
    join(directory, revoked),
    '{"kind":"customer-session-revocation","sequence":"2"}',
  );
  const observed = await readRecoveryLedgerCheckpoint(directory);
  expect(observed).toEqual({
    records: 2,
    sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    verified: false,
  });
  await expect(
    readRecoveryLedgerCheckpoint(directory, observed.sha256),
  ).resolves.toEqual({
    ...observed,
    verified: true,
  });
  await rm(join(directory, revoked));
  await expect(
    readRecoveryLedgerCheckpoint(directory, observed.sha256),
  ).rejects.toThrow("incomplete");
});

it("rejects unavailable storage, invalid expected digests, mixed record kinds and links", async () => {
  withRecoveryNfsMount.mockRejectedValueOnce(new Error("NFS unavailable"));
  await expect(readRecoveryLedgerCheckpoint(directory)).rejects.toThrow(
    "NFS unavailable",
  );
  expect(() => readRecoveryLedgerCheckpoint(directory, "not a digest")).toThrow(
    "Invalid independent recovery checkpoint.",
  );
  await writeFile(join(directory, site), '{"kind":"unrelated"}');
  await expect(readRecoveryLedgerCheckpoint(directory)).rejects.toThrow(
    "Invalid independent recovery ledger record.",
  );
  await rm(join(directory, site));
  await symlink("outside", join(directory, site));
  await expect(readRecoveryLedgerCheckpoint(directory)).rejects.toThrow(
    "Unexpected independent recovery ledger record.",
  );
});

it("verifies a separately written witness and recovers an interrupted dual append idempotently", async () => {
  const witness = join(directory, "witness");
  await mkdir(witness);
  const value = { kind: "site" };
  await expect(verifyRecoveryLedgerCopies(directory, witness)).rejects.toThrow(
    "has no protected records",
  );
  await expect(
    verifyRecoveryLedgerCopies(directory, directory),
  ).rejects.toThrow("separate directories");
  const append = () =>
    withRecoveryLedgerCopies(directory, witness, (ledger, _witness, write) =>
      write(ledger, site, value),
    );
  await writeFile(join(directory, site), JSON.stringify(value));
  await append();
  await expect(
    verifyRecoveryLedgerCopies(directory, witness),
  ).resolves.toMatchObject({
    records: 1,
    verified: true,
  });
  const snapshot = await readVerifiedRecoveryRecords(directory, witness);
  expect(snapshot.records).toEqual([{ name: site, data: value }]);
  expect(snapshot.checkpoint).toMatchObject({ records: 1, verified: true });
  await rm(join(directory, site));
  await expect(verifyRecoveryLedgerCopies(directory, witness)).rejects.toThrow(
    "incomplete",
  );
  await expect(readVerifiedRecoveryRecords(directory, witness)).rejects.toThrow(
    "incomplete",
  );
});
