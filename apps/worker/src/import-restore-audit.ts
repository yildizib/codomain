import { readFile } from "node:fs/promises";
import { importRestoreAudit } from "@codomain/operations/composition";
import { createWorkerDatabase } from "./database.js";

async function run() {
  const [directory, operation, candidate] = process.argv.slice(2);
  const ids = (await readFile("/dev/stdin", "utf8")).trim().split(/\s+/);
  if (!directory || !operation || !candidate)
    throw new Error("Missing restore audit import arguments.");
  const database = createWorkerDatabase(process.env);
  await database.initialize();
  try {
    await database.transaction((manager) =>
      importRestoreAudit(manager, directory, operation, candidate, ids),
    );
  } finally {
    await database.destroy();
  }
}

await run().catch(() => {
  console.error("Restore audit import failed.");
  process.exitCode = 1;
});
