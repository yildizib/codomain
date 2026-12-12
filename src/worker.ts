import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { database } from "./database";
import {
  beginScanAttempt,
  claimJob,
  completeJob,
  failJob,
  reconcileScanAttempts,
  renewJob,
} from "./jobs";
import { scanAndSeal } from "./scan-seal";

@Module({})
class WorkerModule {}
async function main() {
  const quarantineRoot = process.env.QUARANTINE_ROOT;
  const contentRoot = process.env.CONTENT_ROOT;
  const clamHost = process.env.CLAMAV_HOST;
  const clamPort = Number(process.env.CLAMAV_PORT || 3310);
  const leaseSeconds = Number(process.env.WORKER_LEASE_SECONDS || 300);
  if (
    !quarantineRoot ||
    !contentRoot ||
    !clamHost ||
    !Number.isInteger(clamPort) ||
    clamPort < 1 ||
    clamPort > 65535 ||
    !Number.isInteger(leaseSeconds) ||
    leaseSeconds < 3 ||
    leaseSeconds > 3600
  )
    throw new Error("Invalid worker configuration");
  const db = database();
  await db.initialize();
  const app = await NestFactory.createApplicationContext(WorkerModule);
  let stopping = false;
  process.on("SIGTERM", () => {
    stopping = true;
  });
  try {
    while (!stopping) {
      await reconcileScanAttempts(db, contentRoot).catch((error) => {
        if (stopping)
          throw new Error("Attempt reconciliation failed during shutdown", {
            cause: error,
          });
        console.error("Attempt reconciliation failed", error);
      });
      if (stopping) break;
      const claim = await claimJob(db, leaseSeconds);
      if (!claim) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      // A claim admitted before shutdown still owns its scan and heartbeat.
      let renewal: Promise<boolean | void> | undefined;
      const heartbeat = setInterval(
        () => {
          if (renewal) return;
          renewal = renewJob(db, claim, leaseSeconds)
            .catch((error) => console.error("Lease renewal failed", error))
            .finally(() => {
              renewal = undefined;
            });
        },
        Math.max(1000, Math.floor((leaseSeconds * 1000) / 3)),
      );
      try {
        const storageKey = await beginScanAttempt(db, claim);
        if (!storageKey) continue;
        const sealed = await scanAndSeal(
          { ...claim, storageKey },
          {
            quarantineRoot,
            contentRoot,
            clamHost,
            clamPort,
          },
        );
        await completeJob(db, claim, sealed);
      } catch (error) {
        console.error("Scan or seal failed", error);
        await failJob(db, claim);
      } finally {
        clearInterval(heartbeat);
        await renewal;
      }
    }
  } finally {
    await app.close();
    await db.destroy();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
