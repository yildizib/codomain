import { randomBytes } from "node:crypto";
import { EntitySchema, type EntityManager } from "typeorm";

export interface DraftLinkRow {
  token: string;
  activeSiteId: string | null;
  draftId: string;
  generation: number;
}

export const draftLinks = new EntitySchema<DraftLinkRow>({
  name: "DraftLink",
  tableName: "publishing_draft_link",
  columns: {
    token: { type: "varchar", length: 48, primary: true },
    activeSiteId: { name: "active_site_id", type: "uuid", nullable: true },
    draftId: { name: "draft_id", type: "uuid" },
    generation: { type: "integer" },
  },
  uniques: [
    { name: "uq_publishing_active_draft_link", columns: ["activeSiteId"] },
  ],
});

export function readActiveDraftLink(
  manager: EntityManager,
  siteId: string,
  draftId: string,
  generation: number,
) {
  return manager.getRepository(draftLinks).findOneBy({
    activeSiteId: siteId,
    draftId,
    generation,
  });
}

// Mutating callers hold the site row's write lock in their transaction.
export async function ensureDraftLink(
  manager: EntityManager,
  siteId: string,
  draftId: string,
  generation: number,
) {
  const active = await readActiveDraftLink(
    manager,
    siteId,
    draftId,
    generation,
  );
  if (active) return active.token;

  await revokeDraftLink(manager, siteId);
  const token = randomBytes(24).toString("hex");
  await manager.getRepository(draftLinks).insert({
    token,
    activeSiteId: siteId,
    draftId,
    generation,
  });
  return token;
}

export async function revokeDraftLink(manager: EntityManager, siteId: string) {
  const retired = await manager
    .getRepository(draftLinks)
    .update({ activeSiteId: siteId }, { activeSiteId: null });
  return retired.affected === 1;
}

export async function deleteSiteDraftLinks(
  manager: EntityManager,
  siteId: string,
  draftId: string | undefined,
) {
  await manager
    .getRepository(draftLinks)
    .delete(
      draftId
        ? [{ activeSiteId: siteId }, { draftId }]
        : { activeSiteId: siteId },
    );
}

export async function rotateDraftLink(
  manager: EntityManager,
  siteId: string,
  generation: number,
) {
  const active = await manager.getRepository(draftLinks).findOneBy({
    activeSiteId: siteId,
    generation: generation - 1,
  });
  if (active)
    await ensureDraftLink(manager, siteId, active.draftId, generation);
}
