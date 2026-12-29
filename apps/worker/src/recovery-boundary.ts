import { readFile } from "node:fs/promises";
import {
  readReleaseSchema,
  readVerifiedRecoveryRecords,
  verifyRestoredLedgerContinuity,
} from "@codomain/operations/composition";
import {
  listRetiredVersionCounters,
  preserveVersionHighWaterMark,
  readVersionHighWaterMarks,
} from "@codomain/publishing/composition";
import { readSiteAccountId } from "@codomain/sites/composition";
import { createWorkerDatabase } from "./database.js";

const digest = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

function readBoundary(input: unknown, expected: string) {
  if (
    !input ||
    typeof input !== "object" ||
    !("ledgerSha256" in input) ||
    input.ledgerSha256 !== expected ||
    !("sites" in input) ||
    !Array.isArray(input.sites)
  ) {
    throw new Error(
      "The previous target does not agree with the recovery evidence.",
    );
  }
  return input.sites.map((row: unknown) => {
    if (
      !row ||
      typeof row !== "object" ||
      !("siteId" in row) ||
      typeof row.siteId !== "string" ||
      !uuid.test(row.siteId) ||
      !("accountId" in row) ||
      typeof row.accountId !== "string" ||
      !uuid.test(row.accountId) ||
      !("floor" in row) ||
      typeof row.floor !== "number" ||
      !Number.isInteger(row.floor) ||
      row.floor < 1 ||
      row.floor > 2_147_483_647
    ) {
      throw new Error("Invalid previous target version evidence.");
    }
    return { siteId: row.siteId, accountId: row.accountId, floor: row.floor };
  });
}

async function run() {
  const [mode, directory, witness, expected] = process.argv.slice(2);
  if (
    !directory ||
    !witness ||
    (mode !== "capture" && mode !== "apply") ||
    (mode === "apply" && (!expected || !digest.test(expected)))
  ) {
    throw new Error("Invalid recovery boundary arguments.");
  }
  const { checkpoint, records } = await readVerifiedRecoveryRecords(
    directory,
    witness,
  );
  if (expected && expected !== checkpoint.sha256) {
    throw new Error("The ledger advanced after the candidate was loaded.");
  }
  const now = Date.now();
  if (
    records.some(({ data }) => {
      const time = typeof data.at === "string" ? Date.parse(data.at) : NaN;
      return !Number.isFinite(time) || time >= now;
    })
  ) {
    throw new Error(
      "Independent recovery record times cannot be reconciled with the target clock.",
    );
  }
  const database = createWorkerDatabase(process.env);
  await database.initialize();
  try {
    if ((await readReleaseSchema(database)).status !== "current") {
      throw new Error("Cannot verify the schema at the recovery boundary.");
    }
    const boundary = await database.transaction(async (manager) => {
      await verifyRestoredLedgerContinuity(manager, records);
      if (mode === "capture") {
        const sites = [];
        for (const [siteId, floor] of await readVersionHighWaterMarks(
          manager,
        )) {
          const accountId = await readSiteAccountId(manager, siteId);
          if (!accountId)
            throw new Error(
              "The previous target has an orphaned version counter.",
            );
          sites.push({ siteId, accountId, floor });
        }
        for (const retired of await listRetiredVersionCounters(manager))
          sites.push({
            siteId: retired.siteId,
            accountId: retired.accountId,
            floor: retired.lastVersionNumber,
          });
        return { ledgerSha256: checkpoint.sha256, sites };
      }
      const source: unknown = JSON.parse(await readFile("/dev/stdin", "utf8"));
      for (const { siteId, accountId, floor } of readBoundary(
        source,
        checkpoint.sha256,
      )) {
        const owner = await readSiteAccountId(manager, siteId);
        if (!owner) continue;
        if (owner !== accountId)
          throw new Error(
            "A restored version counter has inconsistent ownership.",
          );
        await preserveVersionHighWaterMark(manager, siteId, floor);
      }
      return { ledgerSha256: checkpoint.sha256 };
    });
    console.log(JSON.stringify(boundary));
  } finally {
    await database.destroy();
  }
}

await run().catch(() => {
  console.error("Recovery boundary verification failed; keep ingress closed.");
  process.exitCode = 1;
});
