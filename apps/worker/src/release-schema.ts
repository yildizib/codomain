import { readReleaseSchema } from "@codomain/operations/composition";
import { createWorkerDatabase } from "./database.js";

async function checkSchema() {
  const database = createWorkerDatabase(process.env);
  await database.initialize();
  try {
    console.log(JSON.stringify(await readReleaseSchema(database)));
  } finally {
    await database.destroy();
  }
}

await checkSchema().catch(() => {
  console.error("Release schema inspection failed.");
  process.exitCode = 1;
});
