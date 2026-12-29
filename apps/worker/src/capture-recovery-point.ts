import { parseArgs } from "node:util";
import { captureRecoveryPoint } from "@codomain/operations/composition";

async function run() {
  const { values } = parseArgs({
    options: {
      destination: { type: "string" },
      database: { type: "string" },
      content: { type: "string" },
      configuration: { type: "string" },
      tls: { type: "string" },
      release: { type: "string" },
      schema: { type: "string" },
      parent: { type: "string" },
      status: { type: "string" },
    },
  });
  const {
    destination,
    database,
    content,
    configuration,
    tls,
    release,
    schema,
    parent,
    status,
  } = values;
  if (
    !destination ||
    !database ||
    !content ||
    !configuration ||
    !tls ||
    !release ||
    !schema
  ) {
    throw new Error("Missing recovery capture arguments.");
  }
  const id = await captureRecoveryPoint({
    destination,
    databaseDump: database,
    content,
    configuration,
    tls,
    release,
    schema,
    parentId: parent ?? null,
    ...(status && { statusDirectory: status }),
  });
  console.log(`Verified recovery point ${id}.`);
}

await run().catch(() => {
  console.error(
    "Recovery capture failed. No new backup success was confirmed.",
  );
  process.exitCode = 1;
});
