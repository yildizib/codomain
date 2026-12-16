import { holdRestoredMail } from "@codomain/communications/composition";
import {
  PrivateUploadFiles,
  readSiteDraft,
  removeUnreferencedRestoredFiles,
  verifyRestoredContent,
} from "@codomain/content/composition";
import {
  holdRestoredOperations,
  recordAdminAudit,
} from "@codomain/operations/composition";
import {
  readExportVersions,
  rescheduleRestoredSeoReports,
} from "@codomain/publishing/composition";
import { readSiteAccountId } from "@codomain/sites/composition";
import { createWorkerDatabase } from "./database.js";

async function run() {
  const [mode, point, manifestSha256, ...extra] = process.argv.slice(2);
  if (
    mode === "--record-load" &&
    (extra.length ||
      !point ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(point) ||
      !manifestSha256 ||
      !/^[a-f0-9]{64}$/.test(manifestSha256))
  ) {
    throw new Error("Invalid verified load evidence.");
  }
  const database = createWorkerDatabase(process.env);
  await database.initialize();
  try {
    const files = new PrivateUploadFiles("/var/lib/codomain/uploads");
    const retained = await database.transaction(async (manager) => {
      const sites = new Map<
        string,
        { owner: string; snapshots: Set<string> }
      >();
      const retained = await verifyRestoredContent(
        manager,
        files,
        async ({ accountId, siteId, snapshotId }) => {
          let scope = sites.get(siteId);
          if (!scope) {
            const owner = await readSiteAccountId(manager, siteId);
            if (!owner)
              throw new Error("Restored content refers to an absent site.");
            const draft = await readSiteDraft(manager, siteId);
            const snapshots = new Set(
              (await readExportVersions(manager, siteId)).map(({ id }) => id),
            );
            if (draft) snapshots.add(draft.id);
            scope = { owner, snapshots };
            sites.set(siteId, scope);
          }
          if (scope.owner !== accountId || !scope.snapshots.has(snapshotId)) {
            throw new Error(
              "Restored content does not belong to its site and snapshot.",
            );
          }
        },
      );
      const now = new Date();
      await holdRestoredOperations(manager, now);
      await holdRestoredMail(manager, now);
      await rescheduleRestoredSeoReports(manager, now);
      return retained;
    });
    await removeUnreferencedRestoredFiles(files, retained);
    if (mode === "--record-load" && point && manifestSha256) {
      const id = randomUUID();
      await recordAdminAudit(
        database.manager,
        {
          actor: "recovery-cli",
          action: "recovery.load.verified",
          outcome: "succeeded",
          occurredAt: new Date(),
          details: {
            scope: "platform",
            previous: point,
            backupManifestSha256: manifestSha256,
          },
        },
        id,
      );
      console.log(id);
    }
  } finally {
    await database.destroy();
  }
}

await run().catch(() => {
  console.error("Restored content verification failed; keep ingress closed.");
  process.exitCode = 1;
});
import { randomUUID } from "node:crypto";
