import { refreshCustomerUsage } from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  // Exercise the normal publication job without waiting for the next quarter-hour.
  await database
    .getRepository("UsageRefreshState")
    .update("customer", { refreshedAt: null });
  await refreshCustomerUsage(database.manager, new Date());
} finally {
  await database.destroy();
}
