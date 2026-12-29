import { parseArgs } from "node:util";
import {
  defaultRecoveryRetention,
  pruneRecoveryPoints,
  pruneScopedRestoreBackups,
} from "@codomain/operations/composition";

async function run() {
  const { values } = parseArgs({
    options: {
      destination: { type: "string" },
      daily: {
        type: "string",
        default: String(defaultRecoveryRetention.daily),
      },
      weekly: {
        type: "string",
        default: String(defaultRecoveryRetention.weekly),
      },
      monthly: {
        type: "string",
        default: String(defaultRecoveryRetention.monthly),
      },
    },
  });
  const { destination, daily, weekly, monthly } = values;
  if (!destination) throw new Error("Missing recovery destination.");
  const result = await pruneRecoveryPoints(destination, {
    daily: Number(daily),
    weekly: Number(weekly),
    monthly: Number(monthly),
  });
  console.log(
    `Removed ${result.removedPoints} expired recovery points and ${result.removedObjects} unreferenced objects.`,
  );
  const scoped = await pruneScopedRestoreBackups(destination, new Date());
  console.log(
    `Removed ${scoped.removedBackups} scoped restore backups older than 30 days and ${scoped.removedObjects} unreferenced objects.`,
  );
}

await run().catch(() => {
  console.error("Recovery retention pruning failed.");
  process.exitCode = 1;
});
