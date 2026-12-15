import { refreshCustomerUsage } from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const email = process.argv[2];
  if (email) {
    const account = await database
      .getRepository("PasswordAccount")
      .findOneByOrFail({ email });
    const occurredAt = new Date();
    const month = occurredAt.toISOString().slice(0, 7);
    await database.getRepository("TrafficNotice").insert({
      accountId: account.id,
      scope: "account",
      ownerId: account.id,
      month,
      threshold: 100,
      usedBytes: "100",
      limitBytes: "100",
      occurredAt,
    });
  }
  // Exercise the normal publication job without waiting for the next quarter-hour.
  await database
    .getRepository("UsageRefreshState")
    .update("customer", { refreshedAt: null });
  await refreshCustomerUsage(database.manager, new Date());
} finally {
  await database.destroy();
}
