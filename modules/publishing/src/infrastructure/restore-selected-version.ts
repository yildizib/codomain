import { randomBytes } from "node:crypto";
import type { EntityManager } from "typeorm";
import { preserveVersionHighWaterMark } from "./restore-version-floor.js";
import { siteVersions, type SiteVersionRow } from "./site-version.js";

export type ScopedVersion = Omit<SiteVersionRow, "previewToken">;

// The preview token is a credential and never leaves the current database.
export const scopedVersionColumns = {
  id: true,
  siteId: true,
  number: true,
  fingerprint: true,
  description: true,
  settings: true,
  createdAt: true,
  trashExpiresAt: true,
  previewGeneration: true,
  previewRevoked: true,
} as const;

export function closeRestoredPreview(archived: ScopedVersion): SiteVersionRow {
  return {
    ...archived,
    previewToken: randomBytes(24).toString("hex"),
    previewGeneration: archived.previewGeneration + 1,
    previewRevoked: true,
  };
}

export function readScopedRestoreVersion(
  manager: EntityManager,
  siteId: string,
  id: string,
): Promise<ScopedVersion | null> {
  return manager.getRepository(siteVersions).findOne({
    where: { id, siteId },
    select: scopedVersionColumns,
  });
}

export async function replaceScopedRestoreVersion(
  manager: EntityManager,
  existing: ScopedVersion,
  archived: ScopedVersion,
) {
  if (
    existing.id !== archived.id ||
    existing.siteId !== archived.siteId ||
    existing.number !== archived.number ||
    existing.trashExpiresAt ||
    archived.trashExpiresAt
  ) {
    throw new Error("The selected version cannot be replaced safely.");
  }
  const result = await manager.getRepository(siteVersions).update(
    {
      id: existing.id,
      siteId: existing.siteId,
      number: existing.number,
      previewGeneration: existing.previewGeneration,
    },
    {
      description: archived.description,
      settings: archived.settings,
      fingerprint: archived.fingerprint,
      previewToken: randomBytes(24).toString("hex"),
      previewGeneration: existing.previewGeneration + 1,
      previewRevoked: true,
    },
  );
  if (result.affected !== 1)
    throw new Error("The selected version changed during replacement.");
}

export async function insertScopedRestoreVersion(
  manager: EntityManager,
  archived: ScopedVersion,
) {
  if (archived.trashExpiresAt)
    throw new Error("A trashed archived version cannot be restored safely.");
  const { id, siteId, number } = archived;
  const versions = manager.getRepository(siteVersions);
  const occupied = await versions.findOne({
    where: [{ id }, { siteId, number }],
    select: { id: true },
  });
  if (occupied)
    throw new Error("The archived version conflicts with an existing version.");
  await versions.insert(closeRestoredPreview(archived));
  await preserveVersionHighWaterMark(manager, siteId, number);
}
