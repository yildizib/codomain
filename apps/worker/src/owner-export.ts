import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { ZipFile } from "yazl";
import { recordArchiveReadyNotification } from "@codomain/communications/composition";
import {
  readExportSnapshotFiles,
  readSiteDraft,
} from "@codomain/content/composition";
import { readOwnerExportProfile } from "@codomain/identity/composition";
import {
  failOwnerExport,
  prepareOwnerExport,
  readQueuedOwnerExport,
  readSiteActivity,
  type PrivateExportFiles,
} from "@codomain/operations/composition";
import { readExportVersions } from "@codomain/publishing/composition";
import { listOwnedSites } from "@codomain/sites/composition";
import { readExportUsage } from "@codomain/usage/composition";

type Manager = Parameters<typeof readQueuedOwnerExport>[0];

async function captureOwnerExport(
  transaction: Manager,
  accountId: string,
  now: Date,
  suffix: string,
) {
  const account = await readOwnerExportProfile(transaction, accountId, now);
  if (!account) return undefined;
  const sites = [];
  const snapshots: {
    folder: string;
    files: Awaited<ReturnType<typeof readExportSnapshotFiles>>;
  }[] = [];
  for (const site of await listOwnedSites(transaction, accountId)) {
    if (
      site.state === "purging" ||
      (site.trashExpiresAt && site.trashExpiresAt <= now)
    )
      continue;
    const siteId = site.id;
    const siteFolder = `sites/${siteId}`;
    const draft = await readSiteDraft(transaction, siteId);
    if (draft)
      snapshots.push({
        folder: `${siteFolder}/draft`,
        files: await readExportSnapshotFiles(transaction, {
          accountId,
          siteId,
          snapshotId: draft.id,
        }),
      });
    const versions = [];
    for (const version of await readExportVersions(transaction, siteId)) {
      if (version.trashExpiresAt && version.trashExpiresAt <= now) continue;
      const { id, number, description, settings, createdAt, trashExpiresAt } =
        version;
      snapshots.push({
        folder: `${siteFolder}/versions/${number}`,
        files: await readExportSnapshotFiles(transaction, {
          accountId,
          siteId,
          snapshotId: id,
        }),
      });
      versions.push({
        id,
        number,
        description,
        settings,
        createdAt,
        trashExpiresAt,
      });
    }
    sites.push({
      ...site,
      hostname: `${site.label}.${suffix}`,
      draft: draft
        ? { id: draft.id, revision: draft.revision, settings: draft.settings }
        : null,
      versions,
    });
  }
  return {
    snapshots,
    data: {
      exportedAt: now,
      account,
      sites,
      usage: await readExportUsage(transaction, accountId),
      activity: await readSiteActivity(transaction, accountId, now, null),
    },
  };
}

export async function prepareOwnerArchive(
  manager: Manager,
  id: string,
  files: Pick<PrivateExportFiles, "store" | "discard">,
  content: { streamVerified(accountId: string, sha256: string): Readable },
  suffix: string,
  notify: (accountId: string) => Promise<unknown>,
) {
  const request = await readQueuedOwnerExport(manager, id);
  if (!request) return;
  const { accountId } = request;
  const snapshot = await manager.transaction("REPEATABLE READ", (transaction) =>
    captureOwnerExport(transaction, accountId, new Date(), suffix),
  );
  if (!snapshot) {
    await failOwnerExport(manager, id);
    return;
  }
  const archiveId = randomUUID();
  const zip = new ZipFile();
  const output = zip.outputStream;
  if (!(output instanceof Readable))
    throw new Error("ZIP output is not readable.");
  zip.on("error", (error: Error) => output.destroy(error));
  zip.addBuffer(
    Buffer.from(JSON.stringify(snapshot.data, null, 2)),
    "codomain.json",
  );
  for (const { folder, files: entries } of snapshot.snapshots) {
    if (entries.length === 0) zip.addEmptyDirectory(folder);
    for (const { path, sha256, size } of entries) {
      zip.addReadStreamLazy(`${folder}/${path}`, { size }, (callback) =>
        callback(null, content.streamVerified(accountId, sha256)),
      );
    }
  }
  zip.end();
  try {
    await files.store(accountId, archiveId, output);
  } catch (error) {
    await files.discard(accountId, archiveId);
    throw error;
  }
  const published = await manager.transaction(async (transaction) => {
    const account = await readOwnerExportProfile(
      transaction,
      accountId,
      new Date(),
      "pessimistic_read",
    );
    if (!account) return false;
    const at = new Date();
    if (
      !(await prepareOwnerExport(
        transaction,
        { id, accountId, archiveId },
        at,
        account.deletionDueAt,
      ))
    )
      return false;
    await recordArchiveReadyNotification(transaction, {
      accountId,
      archiveId: id,
      occurredAt: at,
    });
    return true;
  });
  if (published) await notify(accountId);
  else await files.discard(accountId, archiveId);
}
