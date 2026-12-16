import { reconcileRestoredIdentity } from "@codomain/identity/composition";
import {
  readReleaseSchema,
  readVerifiedRecoveryRecords,
} from "@codomain/operations/composition";
import { invalidateRestoredPrivateLinks } from "@codomain/publishing/composition";
import { createWorkerDatabase } from "./database.js";

async function run() {
  const [directory, witness] = process.argv.slice(2);
  if (!directory || !witness)
    throw new Error("Supply the ledger and witness directories.");
  const { checkpoint, records } = await readVerifiedRecoveryRecords(
    directory,
    witness,
  );
  const database = createWorkerDatabase(process.env);
  await database.initialize();
  try {
    if ((await readReleaseSchema(database)).status !== "current") {
      throw new Error("The restored schema does not match the recovery image.");
    }
    await database.transaction(async (manager) => {
      await reconcileRestoredIdentity(manager, records);
      await invalidateRestoredPrivateLinks(manager);
    });
    console.log(JSON.stringify({ ledgerSha256: checkpoint.sha256 }));
  } finally {
    await database.destroy();
  }
}

await run().catch(() => {
  console.error("Restored access reconciliation failed; keep ingress closed.");
  process.exitCode = 1;
});
