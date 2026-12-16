import { stat } from "node:fs/promises";
import { withRecoveryNfsMount } from "./recovery-mount.js";
import { appendRecoveryFile } from "./site-deletion-ledger.js";

export type RecoveryRecordWriter = typeof appendRecoveryFile;

export function withRecoveryLedgerCopies<T>(
  ledgerDirectory: string,
  witnessDirectory: string,
  operation: (
    ledger: string,
    witness: string,
    write: RecoveryRecordWriter,
  ) => Promise<T>,
) {
  return withRecoveryNfsMount(ledgerDirectory, (ledger) =>
    withRecoveryNfsMount(witnessDirectory, async (witness) => {
      const [primary, secondary] = await Promise.all([
        stat(ledger),
        stat(witness),
      ]);
      if (primary.dev === secondary.dev && primary.ino === secondary.ino) {
        throw new Error(
          "The recovery ledger and its witness must be separate directories.",
        );
      }
      return operation(ledger, witness, async (directory, name, record) => {
        if (directory !== ledger)
          throw new Error("Unexpected recovery ledger destination.");
        await appendRecoveryFile(ledger, name, record);
        await appendRecoveryFile(witness, name, record);
      });
    }),
  );
}
