import { parseArgs } from "node:util";
import {
  readRecoveryLedgerCheckpoint,
  verifyRecoveryLedgerCopies,
} from "@codomain/operations/composition";

async function run() {
  const { values } = parseArgs({
    options: {
      directory: { type: "string" },
      expected: { type: "string" },
      witness: { type: "string" },
    },
  });
  if (!values.directory)
    throw new Error("Missing independent recovery ledger directory.");
  if (values.expected && values.witness) {
    throw new Error("Select one source of independent recovery evidence.");
  }
  const result = values.witness
    ? await verifyRecoveryLedgerCopies(values.directory, values.witness)
    : await readRecoveryLedgerCheckpoint(values.directory, values.expected);
  console.log(JSON.stringify(result));
}

await run().catch(() => {
  console.error(
    "Independent recovery ledger verification failed. Access must remain closed.",
  );
  process.exitCode = 1;
});
