import { reconcileRestoredIdentity } from "@codomain/identity/composition";
import {
  readReleaseSchema,
  readVerifiedRecoveryRecords,
  verifyRestoredLedgerContinuity,
} from "@codomain/operations/composition";
import { invalidateRestoredPrivateLinks } from "@codomain/publishing/composition";
import { createWorkerDatabase } from "./database.js";
import { reconcileRestoredOwnerDeletions } from "./restore-owner-deletions.js";
import { reconcileRestoredRestrictions } from "./restore-restrictions.js";
import { reconcileRestoredSiteDeletions } from "./restore-site-deletions.js";
import { reconcileRestoredVersionDeletions } from "./restore-version-deletions.js";

async function run() {
  const [directory, witness, schema] = process.argv.slice(2);
  if (!directory || !witness || !schema || !/^[a-f0-9]{64}$/.test(schema))
    throw new Error(
      "Supply the ledger, witness and archived schema fingerprint.",
    );
  const { checkpoint, records } = await readVerifiedRecoveryRecords(
    directory,
    witness,
  );
  const database = createWorkerDatabase(process.env);
  await database.initialize();
  try {
    const restored = await readReleaseSchema(database);
    if (restored.status !== "current" || restored.actual !== schema) {
      throw new Error(
        "The restored schema does not match the recovery point and image.",
      );
    }
    await database.transaction(async (manager) => {
      await verifyRestoredLedgerContinuity(manager, records);
      await reconcileRestoredIdentity(manager, records);
      await reconcileRestoredRestrictions(manager, records);
      await reconcileRestoredSiteDeletions(manager, records);
      await reconcileRestoredVersionDeletions(manager, records);
      await reconcileRestoredOwnerDeletions(manager, records);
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
