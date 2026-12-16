import { createHash, timingSafeEqual } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { withRecoveryNfsMount } from "./recovery-mount.js";
import { withRecoveryLedgerCopies } from "./recovery-ledger-copies.js";

const recordName =
  /^(site|version|owner-deletion|mcp-security|suspension|administrator-site-deletion|administrator-recovery-code-use|site-link-revocation|customer-session-revocation)-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.json$/i;

export function readRecoveryLedgerCheckpoint(
  directory: string,
  expected?: string,
) {
  return inspectRecoveryLedger(directory, expected, false).then(
    ({ checkpoint }) => checkpoint,
  );
}

function inspectRecoveryLedger(
  directory: string,
  expected: string | undefined,
  retainRecords: boolean,
) {
  if (expected !== undefined && !/^[a-f0-9]{64}$/.test(expected)) {
    throw new Error("Invalid independent recovery checkpoint.");
  }
  return withRecoveryNfsMount(directory, async (mounted) => {
    const entries = await readdir(mounted, { withFileTypes: true });
    const manifests = entries.filter(({ name }) => name.endsWith(".json"));
    const hashes: [string, string][] = [];
    const records: { name: string; data: Readonly<Record<string, unknown>> }[] =
      [];
    for (const entry of manifests) {
      const type = recordName.exec(entry.name)?.[1];
      if (!entry.isFile() || !type) {
        throw new Error("Unexpected independent recovery ledger record.");
      }
      const bytes = await readFile(join(mounted, entry.name));
      const value: unknown = JSON.parse(bytes.toString("utf8"));
      const expectedKind = type === "mcp-security" ? "mcp-token" : type;
      if (
        !value ||
        typeof value !== "object" ||
        !("kind" in value) ||
        value.kind !== expectedKind
      ) {
        throw new Error("Invalid independent recovery ledger record.");
      }
      hashes.push([
        entry.name,
        createHash("sha256").update(bytes).digest("hex"),
      ]);
      if (retainRecords) records.push({ name: entry.name, data: { ...value } });
    }
    hashes.sort(([left], [right]) => left.localeCompare(right));
    const digest = createHash("sha256")
      .update(JSON.stringify(hashes))
      .digest("hex");
    if (
      expected !== undefined &&
      !timingSafeEqual(Buffer.from(expected), Buffer.from(digest))
    ) {
      throw new Error(
        "The independent recovery ledger is incomplete or newer than the supplied checkpoint.",
      );
    }
    return {
      checkpoint: {
        records: hashes.length,
        sha256: digest,
        verified: expected !== undefined,
      },
      records,
    };
  });
}

export function verifyRecoveryLedgerCopies(
  directory: string,
  witnessDirectory: string,
) {
  return inspectRecoveryLedgerCopies(directory, witnessDirectory, false).then(
    ({ checkpoint }) => checkpoint,
  );
}

export function readVerifiedRecoveryRecords(
  directory: string,
  witnessDirectory: string,
) {
  return inspectRecoveryLedgerCopies(directory, witnessDirectory, true);
}

function inspectRecoveryLedgerCopies(
  directory: string,
  witnessDirectory: string,
  retainRecords: boolean,
) {
  return withRecoveryLedgerCopies(
    directory,
    witnessDirectory,
    async (ledger, witness) => {
      const expected = await readRecoveryLedgerCheckpoint(witness);
      if (expected.records === 0) {
        throw new Error(
          "The independent recovery witness has no protected records.",
        );
      }
      return inspectRecoveryLedger(ledger, expected.sha256, retainRecords);
    },
  );
}
