import { expect, it, vi } from "vitest";
import { announcementDraftCommandSchema } from "../contracts/src/announcements";
import {
  announcementDraft,
  listAnnouncementDrafts,
  listAnnouncementVersions,
  saveAnnouncementDraft,
} from "../modules/communications/src/infrastructure/announcement-drafts";
import { AnnouncementDrafts1765756807090 } from "../modules/communications/src/infrastructure/migrations/1765756807090-announcement-drafts";

const id = "baaf24bd-3dc7-450f-b92b-6c5a145918af";
const now = new Date("2026-12-16T00:00:00Z");
const content = {
  severity: "maintenance",
  translations: {
    en: { title: "Notice", body: "Maintenance window." },
    tr: null,
  },
} as const;
const current = { id, version: 2, content, updatedAt: now };

it("requires complete English content and refuses partial translations", () => {
  const create = { action: "create", content } as const;
  expect(announcementDraftCommandSchema.safeParse(create).success).toBe(true);
  for (const translations of [
    { tr: { title: "Bakım", body: "Bakım zamanı." } },
    { ...content.translations, tr: { title: "Bakım", body: "  " } },
  ]) {
    expect(
      announcementDraftCommandSchema.safeParse({
        ...create,
        content: { ...content, translations },
      }).success,
    ).toBe(false);
  }
});

it("handles stale writes, preserves the former draft and rolls back by appending a new version", async () => {
  const prior = {
    ...current,
    version: 1,
    content: { ...content, severity: "warning" },
  };
  const drafts = {
    find: vi.fn().mockResolvedValue([current]),
    findOne: vi.fn().mockResolvedValue(current),
    insert: vi.fn(),
    update: vi.fn(),
  };
  const versions = {
    find: vi.fn().mockResolvedValue([prior]),
    findOneBy: vi.fn().mockResolvedValue(prior),
    insert: vi.fn(),
  };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === announcementDraft ? drafts : versions,
  } as unknown as Parameters<typeof saveAnnouncementDraft>[0];
  const rollback = {
    action: "rollback",
    id,
    expectedVersion: 2,
    version: 1,
  } as const;
  expect(
    await saveAnnouncementDraft(
      manager,
      { ...rollback, expectedVersion: 1 },
      now,
    ),
  ).toEqual({ status: "conflict" });
  expect(versions.insert).not.toHaveBeenCalled();
  expect(drafts.findOne).toHaveBeenCalledWith({
    where: { id },
    lock: { mode: "pessimistic_write" },
  });
  versions.findOneBy.mockResolvedValueOnce(null);
  expect(await saveAnnouncementDraft(manager, rollback, now)).toEqual({
    status: "missing",
  });
  expect(await saveAnnouncementDraft(manager, rollback, now)).toEqual({
    status: "saved",
    draft: { ...prior, version: 3, updatedAt: now.toISOString() },
  });
  expect(versions.insert).toHaveBeenCalledExactlyOnceWith(current);
  expect(drafts.update).toHaveBeenCalledExactlyOnceWith(id, {
    ...prior,
    version: 3,
  });
  expect(await listAnnouncementDrafts(manager)).toEqual([
    { ...current, updatedAt: now.toISOString() },
  ]);
  expect(await listAnnouncementVersions(manager, id, 2)).toEqual([
    { ...prior, updatedAt: now.toISOString() },
  ]);
  expect(
    await saveAnnouncementDraft(manager, { action: "create", content }, now),
  ).toMatchObject({ status: "saved", draft: { version: 1, content } });
  drafts.findOne.mockResolvedValueOnce(null);
  expect(await saveAnnouncementDraft(manager, rollback, now)).toEqual({
    status: "missing",
  });
});

it("protects stored drafts and history when reversing the migration", async () => {
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const exists = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const runner = {
    createTable,
    dropTable,
    manager: { getRepository: () => ({ exists }) },
  } as unknown as Parameters<AnnouncementDrafts1765756807090["up"]>[0];
  const migration = new AnnouncementDrafts1765756807090();
  await migration.up(runner);
  expect(createTable).toHaveBeenCalledTimes(2);
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropTable.mock.calls).toEqual([
    ["communications_announcement_version"],
    ["communications_announcement"],
  ]);
});
