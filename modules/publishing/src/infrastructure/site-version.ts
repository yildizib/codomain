import { randomBytes, randomUUID } from "node:crypto";
import { EntitySchema, type EntityManager } from "typeorm";

export interface SiteVersionRow {
  id: string;
  siteId: string;
  number: number;
  description: string;
  fingerprint: string;
  settings: object;
  createdAt: Date;
  previewToken: string;
  previewGeneration: number;
  previewRevoked: boolean;
}

export const siteVersions = new EntitySchema<SiteVersionRow>({
  name: "SiteVersion",
  tableName: "publishing_site_version",
  columns: {
    id: { type: "uuid", primary: true },
    siteId: { name: "site_id", type: "uuid" },
    number: { type: "integer" },
    description: { type: "varchar", length: 500 },
    fingerprint: { type: "varchar", length: 64 },
    settings: { type: "jsonb" },
    createdAt: { name: "created_at", type: "timestamptz" },
    previewToken: { name: "preview_token", type: "varchar", length: 48 },
    previewGeneration: { name: "preview_generation", type: "integer" },
    previewRevoked: { name: "preview_revoked", type: "boolean" },
  },
  uniques: [
    {
      name: "uq_publishing_site_version_number",
      columns: ["siteId", "number"],
    },
    { name: "uq_publishing_preview_token", columns: ["previewToken"] },
  ],
  indices: [{ columns: ["siteId", "fingerprint"] }],
});

export function readPreview(
  manager: EntityManager,
  siteId: string,
  previewToken: string,
  previewGeneration: number,
) {
  return manager.getRepository(siteVersions).findOneBy({
    siteId,
    previewToken,
    previewGeneration,
    previewRevoked: false,
  });
}

export async function revokePreview(
  manager: EntityManager,
  siteId: string,
  id: string,
) {
  const result = await manager
    .getRepository(siteVersions)
    .update({ id, siteId, previewRevoked: false }, { previewRevoked: true });
  return result.affected === 1;
}

export async function rotateVersionPreviews(
  manager: EntityManager,
  siteId: string,
  generation: number,
) {
  const versions = manager.getRepository(siteVersions);
  const active = await versions.findBy({
    siteId,
    previewGeneration: generation - 1,
    previewRevoked: false,
  });
  for (const { id } of active) {
    await versions.update(
      { id, siteId },
      {
        previewToken: randomBytes(24).toString("hex"),
        previewGeneration: generation,
      },
    );
  }
}

// The caller holds the site write lock and commits the draft rotation in this transaction.
export async function captureSiteVersion(
  manager: EntityManager,
  input: Pick<
    SiteVersionRow,
    | "siteId"
    | "description"
    | "fingerprint"
    | "settings"
    | "createdAt"
    | "previewGeneration"
  >,
  promote: (versionId: string) => Promise<void>,
) {
  const versions = manager.getRepository(siteVersions);
  const existing = await versions.findOne({
    where: { siteId: input.siteId, fingerprint: input.fingerprint },
    order: { number: "DESC" },
  });
  if (existing) return { status: "reused" as const, version: existing };

  const latest = await versions.findOne({
    where: { siteId: input.siteId },
    select: { number: true },
    order: { number: "DESC" },
  });
  const version = {
    ...input,
    id: randomUUID(),
    number: (latest?.number ?? 0) + 1,
    previewToken: randomBytes(24).toString("hex"),
    previewRevoked: false,
  };
  await versions.insert(version);
  await promote(version.id);
  return { status: "captured" as const, version };
}
