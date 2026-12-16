import { randomUUID } from "node:crypto";
import {
  announcementContentSchema,
  type AnnouncementContent,
  type AnnouncementDraftCommand,
} from "@codomain/contracts/announcements";
import { EntitySchema, LessThan, type EntityManager } from "typeorm";

export interface AnnouncementDraftRow {
  id: string;
  version: number;
  content: AnnouncementContent;
  updatedAt: Date;
}

const versionColumn = { type: "integer" } as const;
const contentColumn = { type: "jsonb" } as const;
const updatedAtColumn = { name: "updated_at", type: "timestamptz" } as const;
export const announcementDraft = new EntitySchema<AnnouncementDraftRow>({
  name: "AnnouncementDraft",
  tableName: "communications_announcement",
  columns: {
    id: { type: "uuid", primary: true },
    version: versionColumn,
    content: contentColumn,
    updatedAt: updatedAtColumn,
  },
});
export const announcementVersion = new EntitySchema<AnnouncementDraftRow>({
  name: "AnnouncementVersion",
  tableName: "communications_announcement_version",
  columns: {
    id: { name: "announcement_id", type: "uuid", primary: true },
    version: { ...versionColumn, primary: true },
    content: contentColumn,
    updatedAt: updatedAtColumn,
  },
});

function view(draft: AnnouncementDraftRow) {
  return {
    ...draft,
    content: announcementContentSchema.parse(draft.content),
    updatedAt: draft.updatedAt.toISOString(),
  };
}
export async function readAnnouncementContent(
  manager: EntityManager,
  id: string,
  version: number,
) {
  const key = { id, version };
  const row =
    (await manager.getRepository(announcementDraft).findOneBy(key)) ??
    (await manager.getRepository(announcementVersion).findOneBy(key));
  if (!row) throw new Error("Announcement revision is unavailable.");
  return announcementContentSchema.parse(row.content);
}

export async function listAnnouncementDrafts(manager: EntityManager) {
  const rows = await manager.getRepository(announcementDraft).find({
    order: { updatedAt: "DESC", id: "DESC" },
    take: 100,
  });
  return rows.map(view);
}

export async function listAnnouncementVersions(
  manager: EntityManager,
  id: string,
  before?: number,
) {
  const rows = await manager.getRepository(announcementVersion).find({
    where: before === undefined ? { id } : { id, version: LessThan(before) },
    order: { version: "DESC" },
    take: 50,
  });
  return rows.map(view);
}

export async function saveAnnouncementDraft(
  manager: EntityManager,
  command: AnnouncementDraftCommand,
  now: Date,
) {
  const drafts = manager.getRepository(announcementDraft);
  if (command.action === "create") {
    const draft = {
      id: randomUUID(),
      version: 1,
      content: command.content,
      updatedAt: now,
    };
    await drafts.insert(draft);
    return { status: "saved", draft: view(draft) } as const;
  }

  const current = await drafts.findOne({
    where: { id: command.id },
    lock: { mode: "pessimistic_write" },
  });
  if (!current) return { status: "missing" } as const;
  if (
    current.version !== command.expectedVersion ||
    current.version >= 2_147_483_647
  ) {
    return { status: "conflict" } as const;
  }

  const versions = manager.getRepository(announcementVersion);
  let content: AnnouncementContent;
  if (command.action === "rollback") {
    const previous = await versions.findOneBy({
      id: current.id,
      version: command.version,
    });
    if (!previous) return { status: "missing" } as const;
    content = announcementContentSchema.parse(previous.content);
  } else {
    content = command.content;
  }
  const draft = {
    ...current,
    version: current.version + 1,
    content,
    updatedAt: now,
  };
  await versions.insert(current);
  await drafts.update(current.id, draft);
  return { status: "saved", draft: view(draft) } as const;
}
