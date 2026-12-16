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
  if (expected !== undefined && !/^[a-f0-9]{64}$/.test(expected)) {
    throw new Error("Invalid independent recovery checkpoint.");
  }
  return withRecoveryNfsMount(directory, async (mounted) => {
    const entries = await readdir(mounted, { withFileTypes: true });
    const manifests = entries.filter(({ name }) => name.endsWith(".json"));
    const hashes: [string, string][] = [];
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
      records: hashes.length,
      sha256: digest,
      verified: expected !== undefined,
    };
  });
}

export function verifyRecoveryLedgerCopies(
  directory: string,
  witnessDirectory: string,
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
      return readRecoveryLedgerCheckpoint(ledger, expected.sha256);
    },
  );
}
