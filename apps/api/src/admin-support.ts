import {
  readDraftFile,
  readExportSnapshotFiles,
  readSiteDraft,
} from "@codomain/content/composition";
import { readExportVersions } from "@codomain/publishing/composition";
import { listOwnedSites } from "@codomain/sites/composition";
import { adminSessionLifetimeSeconds } from "@codomain/identity/composition";

type Manager = Parameters<typeof listOwnedSites>[0];

export function readSupportDuration(value: string | undefined) {
  if (value === undefined) return 30;
  const minutes = Number(value);
  const maximum = adminSessionLifetimeSeconds / 60;
  if (
    !/^\d+$/.test(value) ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > maximum
  )
    throw new Error(
      `Invalid CODOMAIN_SUPPORT_DURATION_MINUTES (expected 1–${maximum}).`,
    );
  return minutes;
}

export async function listSupportSites(manager: Manager, accountId: string) {
  const now = new Date();
  return (await listOwnedSites(manager, accountId))
    .filter(
      ({ state, trashExpiresAt }) =>
        state !== "purging" && (!trashExpiresAt || trashExpiresAt > now),
    )
    .map(({ id, name, state }) => ({ id, name, state }));
}

export async function inspectSupportSite(
  manager: Manager,
  accountId: string,
  siteId: string,
) {
  const site = (await listSupportSites(manager, accountId)).find(
    ({ id }) => id === siteId,
  );
  if (!site) return undefined;
  const files = async (snapshotId: string) =>
    (
      await readExportSnapshotFiles(manager, { accountId, siteId, snapshotId })
    ).map(({ path, size }) => ({ path, size }));
  const draft = await readSiteDraft(manager, siteId);
  const versions = [];
  const now = new Date();
  for (const version of await readExportVersions(manager, siteId)) {
    if (!version.trashExpiresAt || version.trashExpiresAt > now)
      versions.push({
        number: version.number,
        description: version.description,
        files: await files(version.id),
      });
  }
  return {
    site,
    draft: draft
      ? { revision: draft.revision, files: await files(draft.id) }
      : null,
    versions,
  };
}

export async function readSupportFile(
  manager: Manager,
  accountId: string,
  siteId: string,
  input: { path: string; version?: number | undefined },
) {
  const site = (await listSupportSites(manager, accountId)).find(
    ({ id }) => id === siteId,
  );
  if (!site) return undefined;
  const now = new Date();
  const snapshot =
    input.version === undefined
      ? await readSiteDraft(manager, siteId)
      : (await readExportVersions(manager, siteId)).find(
          ({ number, trashExpiresAt }) =>
            number === input.version &&
            (!trashExpiresAt || trashExpiresAt > now),
        );
  if (!snapshot) return undefined;
  return readDraftFile(
    manager,
    { accountId, siteId, snapshotId: snapshot.id },
    [input.path],
  );
}
