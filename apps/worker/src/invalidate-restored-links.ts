import { readReleaseSchema } from "@codomain/operations/composition";
import { invalidateRestoredPrivateLinks } from "@codomain/publishing/composition";
import { createWorkerDatabase } from "./database.js";

async function run() {
  const database = createWorkerDatabase(process.env);
  await database.initialize();
  try {
    if ((await readReleaseSchema(database)).status !== "current") {
      throw new Error("The restored schema does not match the recovery image.");
    }
    await database.transaction(invalidateRestoredPrivateLinks);
  } finally {
    await database.destroy();
  }
}

await run().catch(() => {
  console.error(
    "Restored private link invalidation failed; keep ingress closed.",
  );
  process.exitCode = 1;
});
