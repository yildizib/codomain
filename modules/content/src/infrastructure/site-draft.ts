import { randomUUID } from "node:crypto";
import { EntitySchema, type EntityManager } from "typeorm";

export interface SiteDraftRow {
  id: string;
  siteId: string;
  revision: number;
  createdAt: Date;
}

export const siteDraft = new EntitySchema<SiteDraftRow>({
  name: "SiteDraft",
  tableName: "content_site_draft",
  columns: {
    id: { type: "uuid", primary: true },
    siteId: { name: "site_id", type: "uuid" },
    revision: { type: "integer" },
    createdAt: { name: "created_at", type: "timestamptz" },
  },
  uniques: [{ name: "uq_content_site_draft", columns: ["siteId"] }],
});

export async function createEmptySiteDraft(
  manager: EntityManager,
  siteId: string,
  createdAt: Date,
): Promise<string> {
  const id = randomUUID();
  await manager.getRepository(siteDraft).insert({
    id,
    siteId,
    revision: 0,
    createdAt,
  });
  return id;
}

export async function deleteSiteDraft(manager: EntityManager, siteId: string) {
  await manager.getRepository(siteDraft).delete({ siteId });
}

export function readSiteDraft(manager: EntityManager, siteId: string) {
  return manager.getRepository(siteDraft).findOneBy({ siteId });
}
