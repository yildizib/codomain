import { randomUUID } from "node:crypto";
import { EntitySchema, type EntityManager } from "typeorm";

export interface SiteDraftRow {
  id: string;
  siteId: string;
  revision: number;
  createdAt: Date;
  settings?: object;
}

export const siteDraft = new EntitySchema<SiteDraftRow>({
  name: "SiteDraft",
  tableName: "content_site_draft",
  columns: {
    id: { type: "uuid", primary: true },
    siteId: { name: "site_id", type: "uuid" },
    revision: { type: "integer" },
    createdAt: { name: "created_at", type: "timestamptz" },
    settings: { type: "jsonb", default: {} },
  },
  uniques: [{ name: "uq_content_site_draft", columns: ["siteId"] }],
});

export async function createEmptySiteDraft(
  manager: EntityManager,
  siteId: string,
  createdAt: Date,
  settings: object = {},
): Promise<string> {
  const id = randomUUID();
  await manager.getRepository(siteDraft).insert({
    id,
    siteId,
    revision: 0,
    createdAt,
    settings,
  });
  return id;
}

export async function deleteSiteDraft(manager: EntityManager, siteId: string) {
  await manager.getRepository(siteDraft).delete({ siteId });
}

export function readSiteDraft(manager: EntityManager, siteId: string) {
  return manager.getRepository(siteDraft).findOneBy({ siteId });
}
export async function saveDraftRouting(
  manager: EntityManager,
  siteId: string,
  guard: { draftId: string; revision: number },
  settings: object,
  currentSettings: object,
) {
  if (JSON.stringify(currentSettings) === JSON.stringify(settings))
    return {
      status: "unchanged" as const,
      draftId: guard.draftId,
      revision: guard.revision,
    };
  const revision = guard.revision + 1;
  const result = await manager
    .getRepository(siteDraft)
    .update(
      { siteId, id: guard.draftId, revision: guard.revision },
      { revision, settings },
    );
  return result.affected === 1
    ? { status: "saved" as const, draftId: guard.draftId, revision }
    : { status: "stale" as const };
}
