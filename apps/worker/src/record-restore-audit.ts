import { appendRestoreAudit } from "@codomain/operations/composition";

async function run() {
  const [
    directory,
    operation = "",
    operator = "",
    source = "",
    candidate = "",
    point = "",
    step = "",
    result,
  ] = process.argv.slice(2);
  if (
    !directory ||
    !/^[a-f0-9]{32}$/.test(operation) ||
    !/^[a-zA-Z0-9._-]{1,80}$/.test(operator) ||
    !/^[a-z][a-z0-9-]+$/.test(source) ||
    !/^[a-z][a-z0-9-]+$/.test(candidate) ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(point) ||
    !/^[a-z][a-z-]+$/.test(step) ||
    (result !== "started" && result !== "succeeded" && result !== "failed")
  ) {
    throw new Error("Invalid restore audit event.");
  }
  const id = await appendRestoreAudit(directory, {
    operation,
    operator,
    source,
    candidate,
    point,
    step,
    result,
  });
  console.log(id);
}

await run().catch(() => {
  console.error("Independent restore audit could not be recorded.");
  process.exitCode = 1;
});
