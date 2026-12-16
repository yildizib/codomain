import { randomBytes, randomUUID } from "node:crypto";
import { EntitySchema, IsNull, type EntityManager } from "typeorm";
import {
  planVersionRetention,
  versionRetention,
} from "../domain/version-retention.js";
import { publishingSites } from "./publishing-site.js";
import { scheduleSeoReport } from "./seo-report.js";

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
  trashExpiresAt: Date | null;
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
    trashExpiresAt: {
      name: "trash_expires_at",
      type: "timestamptz",
      nullable: true,
    },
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
    trashExpiresAt: IsNull(),
  });
}

export function readSeoVersion(manager: EntityManager, id: string) {
  return manager
    .getRepository(siteVersions)
    .findOneBy({ id, trashExpiresAt: IsNull() });
}

export function readExportVersions(manager: EntityManager, siteId: string) {
  return manager.getRepository(siteVersions).find({
    where: { siteId },
    select: {
      id: true,
      number: true,
      description: true,
      settings: true,
      createdAt: true,
      trashExpiresAt: true,
    },
    order: { number: "ASC", id: "ASC" },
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
export async function issueVersionPreview(
  manager: EntityManager,
  siteId: string,
  id: string,
  generation: number,
) {
  const versions = manager.getRepository(siteVersions);
  const version = await versions.findOneBy({
    id,
    siteId,
    trashExpiresAt: IsNull(),
  });
  if (!version) return { status: "not-found" } as const;
  if ((await readPublishingSite(manager, siteId)).liveVersionId === id)
    return { status: "live-version" } as const;
  if (!version.previewRevoked && version.previewGeneration === generation)
    return { status: "preview-ready", token: version.previewToken } as const;
  const token = randomBytes(24).toString("hex");
  await versions.update(
    { id, siteId },
    {
      previewToken: token,
      previewGeneration: generation,
      previewRevoked: false,
    },
  );
  return { status: "preview-ready", token } as const;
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
    trashExpiresAt: IsNull(),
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

// Legacy sites acquire a sequence row before allocating or purging any version.
export async function readPublishingSite(
  manager: EntityManager,
  siteId: string,
) {
  const existing = await manager
    .getRepository(publishingSites)
    .findOneBy({ siteId });
  if (existing) return existing;
  const latest = await manager.getRepository(siteVersions).findOne({
    where: { siteId },
    select: { number: true },
    order: { number: "DESC" },
  });
  return {
    siteId,
    lastVersionNumber: latest?.number ?? 0,
    versionLimit: versionRetention.defaultLimit,
    appliedVersionLimit: versionRetention.defaultLimit,
    liveVersionId: null,
  };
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
  protectedResetTarget?: string,
  configuredLimit?: number,
) {
  const versions = manager.getRepository(siteVersions);
  const existing = await versions.findOne({
    where: {
      siteId: input.siteId,
      fingerprint: input.fingerprint,
      trashExpiresAt: IsNull(),
    },
    order: { number: "DESC" },
  });
  if (existing) return { status: "reused" as const, version: existing };

  const state = await readPublishingSite(manager, input.siteId);
  const effectiveLimit = configuredLimit ?? state.versionLimit;
  const retained = await versions.findBy({
    siteId: input.siteId,
    trashExpiresAt: IsNull(),
  });
  const retention = planVersionRetention(
    retained,
    effectiveLimit,
    state.liveVersionId,
    protectedResetTarget,
    state.appliedVersionLimit,
  );
  if (retention.status !== "available") return retention;
  const version = {
    ...input,
    id: randomUUID(),
    number: state.lastVersionNumber + 1,
    previewToken: randomBytes(24).toString("hex"),
    previewRevoked: false,
    trashExpiresAt: null,
  };
  if ("evict" in retention)
    await trashVersion(manager, input.siteId, retention.evict, input.createdAt);
  await manager.getRepository(publishingSites).upsert(
    {
      ...state,
      lastVersionNumber: version.number,
      appliedVersionLimit: effectiveLimit,
    },
    ["siteId"],
  );
  await versions.insert(version);
  await promote(version.id);
  await scheduleSeoReport(manager, version.id, input.createdAt);
  return { status: "captured" as const, version };
}

export function trashVersion(
  manager: EntityManager,
  siteId: string,
  id: string,
  now: Date,
) {
  return manager.getRepository(siteVersions).update(
    { siteId, id, trashExpiresAt: IsNull() },
    {
      trashExpiresAt: new Date(
        now.getTime() + versionRetention.trashMilliseconds,
      ),
      previewRevoked: true,
    },
  );
}
