import { readFileSync } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import {
  adminRestorePreviewSchema,
  scopedRestoreTargetSchema,
} from "@codomain/contracts/admin";
import {
  hasVerifiedRestoreLoad,
  readReleaseSchema,
  readVerifiedRecoveryRecords,
  scopedRestorePreviewTtlSeconds,
  verifyRestoredLedgerContinuity,
  writeScopedRestorePreview,
} from "@codomain/operations/composition";
import { Redis } from "ioredis";
import { createWorkerDatabase } from "./database.js";
import { previewScopedRestore } from "./scoped-restore-preview.js";
import {
  readScopedRestoreStorage,
  serveScopedRestore,
} from "./serve-scoped-restore.js";

const digest = /^[a-f0-9]{64}$/;
const pointId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
let verificationStep = "reading the scope and load receipt";

async function run() {
  const [state, directory, witness, mode, ...extra] = process.argv.slice(2);
  if (
    !state ||
    !directory ||
    !witness ||
    (mode !== undefined && mode !== "--publish" && mode !== "--serve") ||
    (mode !== "--serve" && extra.length > 0) ||
    ![state, directory, witness].every(isAbsolute)
  ) {
    throw new Error(
      "Expected trusted restore state and independent mount paths.",
    );
  }
  const storage =
    mode === "--serve" ? readScopedRestoreStorage(extra) : undefined;
  const target = scopedRestoreTargetSchema.parse(
    JSON.parse(readFileSync(0, "utf8")),
  );
  const receipt: unknown = JSON.parse(
    await readFile(join(state, "load-complete"), "utf8"),
  );
  if (
    !receipt ||
    typeof receipt !== "object" ||
    !("point" in receipt) ||
    typeof receipt.point !== "string" ||
    !pointId.test(receipt.point) ||
    !("loadId" in receipt) ||
    typeof receipt.loadId !== "string" ||
    !pointId.test(receipt.loadId) ||
    !("manifestSha256" in receipt) ||
    typeof receipt.manifestSha256 !== "string" ||
    !digest.test(receipt.manifestSha256) ||
    !("ledgerSha256" in receipt) ||
    typeof receipt.ledgerSha256 !== "string" ||
    !digest.test(receipt.ledgerSha256)
  ) {
    throw new Error("Invalid scoped recovery load receipt.");
  }
  const { point, loadId, manifestSha256, ledgerSha256 } = receipt;
  const checkFence = async () => {
    const admission = await lstat(join(state, "admission-started")).catch(
      (error: unknown) => {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT"
        )
          return undefined;
        throw error;
      },
    );
    if (admission)
      throw new Error("The source may already have admitted public access.");
    const fence: unknown = JSON.parse(
      await readFile(join(state, "restore-in-progress"), "utf8"),
    );
    if (
      !fence ||
      typeof fence !== "object" ||
      !("id" in fence) ||
      fence.id !== point ||
      !("manifestSha256" in fence) ||
      fence.manifestSha256 !== manifestSha256
    ) {
      throw new Error(
        "The isolated restore fence does not match the load receipt.",
      );
    }
  };
  verificationStep = "checking the isolated restore fence";
  await checkFence();
  const checkLedger = async () => {
    const { checkpoint, records } = await readVerifiedRecoveryRecords(
      directory,
      witness,
    );
    if (checkpoint.sha256 !== ledgerSha256)
      throw new Error(
        "The protection records changed after the source was loaded.",
      );
    return records;
  };
  verificationStep = "checking the independent protection records";
  const records = await checkLedger();
  verificationStep = "connecting to both PostgreSQL endpoints";
  const current = createWorkerDatabase(process.env);
  const sourceEnv = {
    CODOMAIN_DB_HOST: process.env.CODOMAIN_SCOPED_RESTORE_SOURCE_HOST,
    CODOMAIN_DB_PORT: process.env.CODOMAIN_SCOPED_RESTORE_SOURCE_PORT,
    CODOMAIN_DB_PASSWORD: process.env.CODOMAIN_SCOPED_RESTORE_SOURCE_PASSWORD,
  };
  if (
    process.env.CODOMAIN_DB_HOST === sourceEnv.CODOMAIN_DB_HOST &&
    Number(process.env.CODOMAIN_DB_PORT ?? "5432") ===
      Number(sourceEnv.CODOMAIN_DB_PORT ?? "5432")
  ) {
    throw new Error(
      "The recovery source must be an isolated PostgreSQL endpoint.",
    );
  }
  const source = createWorkerDatabase(sourceEnv);
  await current.initialize();
  try {
    await source.initialize();
    try {
      verificationStep = "checking both database schemas";
      if (
        (await readReleaseSchema(current)).status !== "current" ||
        (await readReleaseSchema(source)).status !== "current"
      ) {
        throw new Error(
          "The current and isolated databases must use the reviewed schema.",
        );
      }
      const evidence = { point, manifestSha256, ledgerSha256 };
      const verifyLoadedScope = async (
        active: typeof current.manager,
        archive: typeof source.manager,
      ) => {
        verificationStep = "matching the isolated database to its load receipt";
        if (
          !(await hasVerifiedRestoreLoad(
            archive,
            loadId,
            point,
            manifestSha256,
          )) ||
          (await hasVerifiedRestoreLoad(active, loadId, point, manifestSha256))
        ) {
          throw new Error(
            "The connected source is not the fenced verified load.",
          );
        }
        await verifyRestoredLedgerContinuity(archive, records);
      };
      const now = new Date();
      verificationStep = "verifying the loaded scope";
      const preview = await current.transaction(
        "REPEATABLE READ",
        async (active) => {
          await verifyRestoredLedgerContinuity(active, records);
          return source.transaction("REPEATABLE READ", async (archive) => {
            await verifyLoadedScope(active, archive);
            verificationStep =
              "comparing the selected account, site or version";
            return previewScopedRestore(active, archive, target, evidence, now);
          });
        },
      );
      verificationStep =
        "rechecking the independent protection records and fence";
      await checkLedger();
      await checkFence();
      if (mode) {
        verificationStep =
          "publishing the verified preview to the Super Admin panel";
        const host = process.env.CODOMAIN_REDIS_HOST;
        if (!host) throw new Error("The current Redis endpoint is required.");
        const redis = new Redis({ host, maxRetriesPerRequest: 1 });
        try {
          const published = adminRestorePreviewSchema.parse({
            ...preview,
            expiresAt: new Date(
              Date.now() + scopedRestorePreviewTtlSeconds * 1000,
            ).toISOString(),
          });
          await writeScopedRestorePreview(
            redis,
            published.previewSha256,
            JSON.stringify(published),
          );
          console.log(JSON.stringify(published));
          if (storage) {
            verificationStep = "waiting for one Super Admin request";
            const backup = await serveScopedRestore({
              redis,
              state,
              storage,
              preview: published,
              current,
              archived: source,
              evidence,
              onRequest: () => {
                verificationStep = "running the requested recovery";
              },
              verifyBoundary: async (active, archive) => {
                await checkFence();
                await checkLedger();
                await verifyRestoredLedgerContinuity(active, records);
                await verifyLoadedScope(active, archive);
                verificationStep = "verifying and replacing the selected scope";
              },
            });
            console.log(JSON.stringify({ replaced: true, backup }));
          }
        } finally {
          redis.disconnect();
        }
        return;
      }
      console.log(JSON.stringify(preview));
    } finally {
      await source.destroy();
    }
  } finally {
    await current.destroy();
  }
}

await run().catch(() => {
  console.error(
    `Scoped restore preview could not be verified while ${verificationStep}.`,
  );
  process.exitCode = 1;
});
