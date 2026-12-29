import { In, Not, type EntityManager } from "typeorm";
import { versionRetention } from "../domain/version-retention.js";
import { publishingSites, type PublishingSiteRow } from "./publishing-site.js";
import {
  closeRestoredPreview,
  scopedVersionColumns,
  type ScopedVersion,
} from "./restore-selected-version.js";
import { readRetiredVersionFloor } from "./restore-version-floor.js";
import { retiredSites } from "./retired-site.js";
import { scheduleSeoReport } from "./seo-report.js";
import { readPublishingSite, siteVersions } from "./site-version.js";

export function readScopedRestoreVersions(
  manager: EntityManager,
  siteId: string,
): Promise<ScopedVersion[]> {
  return manager.getRepository(siteVersions).find({
    where: { siteId },
    select: scopedVersionColumns,
    order: { number: "ASC" },
  });
}

// The caller holds the site row's write lock in this transaction.
export async function replaceScopedRestoreVersions(
  manager: EntityManager,
  siteId: string,
  archived: {
    publishing: PublishingSiteRow;
    versions: readonly ScopedVersion[];
  },
  now: Date,
) {
  const repository = manager.getRepository(siteVersions);
  const { publishing, versions } = archived;
  if (
    versions.some((version) => version.siteId !== siteId) ||
    (await repository.existsBy({
      id: In(versions.map(({ id }) => id)),
      siteId: Not(siteId),
    }))
  ) {
    throw new Error("An archived version belongs to another site.");
  }
  const { liveVersionId } = publishing;
  if (
    liveVersionId &&
    !versions.some(
      ({ id, trashExpiresAt }) => id === liveVersionId && !trashExpiresAt,
    )
  )
    throw new Error("The archived live version is unavailable.");

  const sites = manager.getRepository(publishingSites);
  const { versionLimit, appliedVersionLimit } =
    (await sites.findOneBy({ siteId })) ?? publishing;
  const { lastVersionNumber } = await readPublishingSite(manager, siteId);
  const retiredFloor = await readRetiredVersionFloor(manager, siteId);
  await repository.delete({ siteId });
  await sites.upsert(
    {
      siteId,
      versionLimit,
      appliedVersionLimit,
      liveVersionId,
      lastVersionNumber: Math.max(
        lastVersionNumber,
        retiredFloor,
        publishing.lastVersionNumber,
        ...versions.map(({ number }) => number),
      ),
    },
    ["siteId"],
  );
  await manager.getRepository(retiredSites).delete({ siteId });
  if (versions.length)
    await repository.insert(
      versions.map((version) => ({
        ...closeRestoredPreview(version),
        // An archived deadline may have passed and would purge the version again.
        trashExpiresAt: version.trashExpiresAt
          ? new Date(now.getTime() + versionRetention.trashMilliseconds)
          : null,
      })),
    );
  for (const { id } of versions) await scheduleSeoReport(manager, id, now);
}
