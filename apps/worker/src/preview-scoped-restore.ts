import { readFileSync } from "node:fs";
import { lstat, mkdir, readFile, rmdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import {
  adminRestorePreviewSchema,
  scopedRestoreTargetSchema,
  scopedRestoreApplyInputSchema,
} from "@codomain/contracts/admin";
import { PrivateUploadFiles } from "@codomain/content/composition";
import { RedisAdminSessions } from "@codomain/identity/composition";
import {
  hasVerifiedRestoreLoad,
  readReleaseSchema,
  readVerifiedRecoveryRecords,
  scopedRestorePreviewTtlSeconds,
  verifyRestoredLedgerContinuity,
  writeScopedRestorePreview,
} from "@codomain/operations/composition";
import { Redis } from "ioredis";
import { applyScopedAccount } from "./apply-scoped-account.js";
import { applyScopedSite } from "./apply-scoped-site.js";
import { applyScopedVersion } from "./apply-scoped-version.js";
import { createWorkerDatabase } from "./database.js";
import { previewScopedRestore } from "./scoped-restore-preview.js";

const digest = /^[a-f0-9]{64}$/;
const pointId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
let verificationStep = "reading the scope and load receipt";

async function run() {
  const [state, directory, witness, mode, ...extra] = process.argv.slice(2);
  if (
    !state ||
    !directory ||
    !witness ||
    (mode !== undefined && mode !== "--publish" && mode !== "--apply") ||
    (mode === "--apply"
      ? extra.length !== 3 || !extra.every(isAbsolute)
      : extra.length > 0) ||
    ![state, directory, witness].every(isAbsolute)
  ) {
    throw new Error(
      "Expected trusted restore state and independent mount paths.",
    );
  }
  const input: unknown = JSON.parse(readFileSync(0, "utf8"));
  const apply =
    mode === "--apply" ? scopedRestoreApplyInputSchema.parse(input) : undefined;
  const target =
    apply?.command.target ?? scopedRestoreTargetSchema.parse(input);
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
      if (apply) {
        const [backupDirectory, currentRoot, archivedRoot] = extra;
        if (
          !backupDirectory ||
          !currentRoot ||
          !archivedRoot ||
          currentRoot === archivedRoot
        ) {
          throw new Error(
            "Separate current, archived and backup storage is required.",
          );
        }
        const host = process.env.CODOMAIN_REDIS_HOST;
        if (!host) throw new Error("The current Redis endpoint is required.");
        const project = basename(state);
        if (!/^[a-z][a-z0-9-]+$/.test(project))
          throw new Error("Invalid isolated project state path.");
        const lock = join(dirname(state), `.operation-${project}`);
        await mkdir(lock);
        const redis = new Redis({ host, maxRetriesPerRequest: 1 });
        try {
          const sessions = new RedisAdminSessions(redis);
          const session = await sessions.read(apply.sessionToken);
          if (!session)
            throw new Error(
              "The authorizing administrator session is unavailable.",
            );
          const replaceScope = {
            account: applyScopedAccount,
            site: applyScopedSite,
            version: applyScopedVersion,
          }[target.scope];
          const backup = await replaceScope({
            current,
            archived: source,
            command: apply.command,
            authorizationId: apply.authorizationId,
            actor: { ...session, token: apply.sessionToken },
            evidence,
            currentFiles: new PrivateUploadFiles(currentRoot),
            archivedFiles: new PrivateUploadFiles(archivedRoot),
            backupDirectory,
            verifyBoundary: async (active, archive) => {
              const activeSession = await sessions.read(apply.sessionToken);
              if (
                activeSession?.adminId !== session.adminId ||
                activeSession.version !== session.version
              )
                throw new Error(
                  "The authorizing administrator session changed.",
                );
              await checkFence();
              await checkLedger();
              await verifyRestoredLedgerContinuity(active, records);
              await verifyLoadedScope(active, archive);
              verificationStep = "verifying and replacing the selected scope";
            },
          });
          console.log(JSON.stringify({ replaced: true, backup }));
        } finally {
          redis.disconnect();
          await rmdir(lock);
        }
        return;
      }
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
            return previewScopedRestore(
              active,
              archive,
              target,
              { point, manifestSha256, ledgerSha256 },
              now,
            );
          });
        },
      );
      verificationStep =
        "rechecking the independent protection records and fence";
      await checkLedger();
      await checkFence();
      if (mode === "--publish") {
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
