import { parseArgs } from "node:util";
import { stageRecoveryPoint } from "@codomain/operations/composition";

async function run() {
  const { values } = parseArgs({
    options: {
      source: { type: "string" },
      point: { type: "string" },
      destination: { type: "string" },
    },
  });
  if (!values.source || !values.point || !values.destination) {
    throw new Error("Missing restore staging arguments.");
  }
  console.log(
    JSON.stringify(
      await stageRecoveryPoint(values.source, values.point, values.destination),
    ),
  );
}

await run().catch(() => {
  console.error("Recovery staging failed; no target data was replaced.");
  process.exitCode = 1;
});
