import { readFile, realpath } from "node:fs/promises";
import { deleteSiteDraft } from "@codomain/content/composition";
import { lockVerifiedSiteOwner } from "@codomain/identity/composition";
import {
  listPendingSiteDeletions,
  markSiteDeletionProtected,
  protectPendingMcpChanges,
  protectSiteDeletion,
  recordPendingSiteDeletion,
} from "@codomain/operations/composition";
import {
  finalizeSiteDeletion,
  PostgresSitePurge,
} from "@codomain/sites/composition";
import type { createWorkerDatabase } from "./database.js";

export async function verifyRecoveryLedgerMount(directory: string) {
  const target = await realpath(directory);
  const mounts = await readFile("/proc/self/mountinfo", "utf8");
  const mounted = mounts
    .split("\n")
    .some(
      (line) =>
        line
          .split(" ")[4]
          ?.replace(/\\([0-7]{3})/g, (_, code: string) =>
            String.fromCharCode(Number.parseInt(code, 8)),
          ) === target,
    );
  if (target === "/" || !mounted) {
    throw new Error("The independent recovery ledger mount is unavailable.");
  }
}

export async function sweepRecoveryRecords(
  database: ReturnType<typeof createWorkerDatabase>,
  ledgerDirectory: string | undefined,
) {
  await sweepSiteDeletions(
    database,
    ledgerDirectory,
    verifyRecoveryLedgerMount,
  );
  if (ledgerDirectory) {
    await protectPendingMcpChanges(
      database.manager,
      ledgerDirectory,
      verifyRecoveryLedgerMount,
    );
  }
}

export async function sweepSiteDeletions(
  database: ReturnType<typeof createWorkerDatabase>,
  ledgerDirectory: string | undefined,
  verifyMount: (directory: string) => Promise<void>,
) {
  const purge = new PostgresSitePurge(database.manager, {
    lockEligibleOwner: lockVerifiedSiteOwner,
    recordPending: recordPendingSiteDeletion,
  });
  await purge.expire(new Date());
  if (!ledgerDirectory) return;
  const pending = await listPendingSiteDeletions(database.manager);
  if (!pending.length) return;
  await verifyMount(ledgerDirectory);
  for (const entry of pending) {
    await protectSiteDeletion(ledgerDirectory, entry);
    await finalizeSiteDeletion(
      database.manager,
      entry.siteId,
      deleteSiteDraft,
      markSiteDeletionProtected,
    );
  }
}
