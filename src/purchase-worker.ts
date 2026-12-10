import "reflect-metadata";
import { database } from "./database";
import { claimPurchase, processPurchase } from "./purchase-jobs";
import { purchaseConfig } from "./purchase-provider";

async function main() {
  if (!purchaseConfig())
    throw new Error("Local synthetic purchase configuration unavailable");
  const db = database();
  await db.initialize();
  let stopping = false;
  process.on("SIGTERM", () => {
    stopping = true;
  });
  try {
    while (!stopping) {
      const claim = await claimPurchase(db);
      if (claim) {
        try {
          await processPurchase(db, claim);
        } catch {
          console.error("Purchase processing failed");
        }
      } else await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  } finally {
    await db.destroy();
  }
}
main().catch(() => {
  console.error("Purchase worker unavailable");
  process.exitCode = 1;
});
