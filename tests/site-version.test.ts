import { expect, it, vi } from "vitest";
import { versionSettingsSchema } from "../contracts/src/mcp-sites";
import { readDraftSnapshot } from "../modules/content/src/infrastructure/draft-snapshot";
import { DraftSettings1765756806620 } from "../modules/content/src/infrastructure/1765756806620-draft-settings";
import { SiteVersions1765756806610 } from "../modules/publishing/src/infrastructure/1765756806610-site-versions";
import {
  captureSiteVersion,
  readPreview,
  revokePreview,
  rotateVersionPreviews,
} from "../modules/publishing/src/infrastructure/site-version";

it("validates settings and rejects external destinations, chains and loops", () => {
  expect(versionSettingsSchema.parse({})).toEqual({
    spa: false,
    redirects: [],
    sitemapRoutes: [],
  });
  const rule = (from: string, to: string) => ({ from, to, status: 301 });
  expect(
    versionSettingsSchema.safeParse({ redirects: [rule("/old/*", "/new")] })
      .success,
  ).toBe(true);
  for (const redirects of [
    [rule("/old", "//elsewhere.test")],
    [rule("/old", "/new"), rule("/new", "/final")],
    [rule("/old/*", "/old/nested")],
    [rule("/a", "/b"), rule("/a", "/b")],
  ])
    expect(versionSettingsSchema.safeParse({ redirects }).success).toBe(false);
});

it("replaces only previews from the previous active generation", async () => {
  const siteId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const findBy = vi.fn().mockResolvedValue([{ id }]);
  const update = vi.fn();
  const manager = {
    getRepository: () => ({ findBy, update }),
  } as unknown as Parameters<typeof rotateVersionPreviews>[0];
  await rotateVersionPreviews(manager, siteId, 4);
  expect(findBy).toHaveBeenCalledWith({
    siteId,
    previewGeneration: 3,
    previewRevoked: false,
  });
  expect(update).toHaveBeenCalledExactlyOnceWith(
    { id, siteId },
    {
      previewToken: expect.stringMatching(/^[a-f0-9]{48}$/),
      previewGeneration: 4,
    },
  );
});

it("prevents migration rollback from discarding stored versions or draft settings", async () => {
  const drafts = new DraftSettings1765756806620();
  const versions = new SiteVersions1765756806610();
  const addColumn = vi.fn();
  const dropColumn = vi.fn();
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const exists = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const find = vi
    .fn()
    .mockResolvedValueOnce([{ settings: { spa: true } }])
    .mockResolvedValueOnce([{ settings: {} }]);
  const runner = {
    addColumn,
    dropColumn,
    createTable,
    dropTable,
    manager: { getRepository: () => ({ exists, find }) },
  } as unknown as Parameters<typeof drafts.up>[0];
  await drafts.up(runner);
  await versions.up(runner);
  expect(addColumn).toHaveBeenCalledWith(
    "content_site_draft",
    expect.objectContaining({ name: "settings" }),
  );
  expect(createTable).toHaveBeenCalledWith(
    expect.objectContaining({ name: "publishing_site_version" }),
  );
  await expect(drafts.down(runner)).rejects.toThrow("Refusing to discard");
  await expect(versions.down(runner)).rejects.toThrow("Refusing to discard");
  expect(dropColumn).not.toHaveBeenCalled();
  expect(dropTable).not.toHaveBeenCalled();
  await drafts.down(runner);
  await versions.down(runner);
  expect(dropColumn).toHaveBeenCalledWith("content_site_draft", "settings");
  expect(dropTable).toHaveBeenCalledWith("publishing_site_version");
});

it("allocates a new local number only for new content and never replaces a revoked preview on reuse", async () => {
  const siteId = crypto.randomUUID();
  const input = {
    siteId,
    description: "Initial capture",
    fingerprint: "a".repeat(64),
    settings: { spa: false },
    createdAt: new Date(),
    previewGeneration: 2,
  };
  const records = {
    findOne: vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ number: 7 }),
    findOneBy: vi.fn(),
    insert: vi.fn(),
    update: vi
      .fn()
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 0 }),
  };
  const manager = { getRepository: () => records } as unknown as Parameters<
    typeof captureSiteVersion
  >[0];
  const promote = vi.fn();
  const first = await captureSiteVersion(manager, input, promote);
  expect(first).toMatchObject({
    status: "captured",
    version: { number: 8, previewRevoked: false },
  });
  expect(promote).toHaveBeenCalledExactlyOnceWith(first.version.id);
  await expect(revokePreview(manager, siteId, first.version.id)).resolves.toBe(
    true,
  );
  await expect(revokePreview(manager, siteId, first.version.id)).resolves.toBe(
    false,
  );
  records.findOne.mockResolvedValueOnce({
    ...first.version,
    previewRevoked: true,
  });
  await expect(captureSiteVersion(manager, input, promote)).resolves.toEqual({
    status: "reused",
    version: { ...first.version, previewRevoked: true },
  });
  expect(records.insert).toHaveBeenCalledTimes(1);
  await readPreview(manager, siteId, first.version.previewToken, 2);
  expect(records.findOneBy).toHaveBeenLastCalledWith({
    siteId,
    previewToken: first.version.previewToken,
    previewGeneration: 2,
    previewRevoked: false,
  });
});

it("moves only the guarded draft references and inherits the settings without copying blob storage", async () => {
  const draft = {
    accountId: crypto.randomUUID(),
    siteId: crypto.randomUUID(),
    snapshotId: crypto.randomUUID(),
  };
  const entries = [
    { ...draft, path: "index.html", blobId: crypto.randomUUID() },
  ];
  const files = {
    find: vi.fn().mockResolvedValueOnce([]).mockResolvedValue(entries),
    update: vi.fn(),
    insert: vi.fn(),
  };
  const drafts = { insert: vi.fn(), delete: vi.fn() };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "FileReference" ? files : drafts,
  } as unknown as Parameters<typeof readDraftSnapshot>[0];
  await expect(readDraftSnapshot(manager, draft, {})).resolves.toBeUndefined();
  const settings = { spa: true };
  const snapshot = await readDraftSnapshot(manager, draft, settings);
  const unchanged = await readDraftSnapshot(manager, draft, settings);
  expect(unchanged?.fingerprint).toBe(snapshot?.fingerprint);
  const changed = await readDraftSnapshot(manager, draft, { spa: false });
  expect(changed?.fingerprint).not.toBe(snapshot?.fingerprint);
  const versionId = crypto.randomUUID();
  const now = new Date();
  const newDraftId = await snapshot?.promote(versionId, now);
  expect(newDraftId).not.toBe(draft.snapshotId);
  expect(files.update).toHaveBeenCalledWith(draft, { snapshotId: versionId });
  expect(drafts.delete).toHaveBeenCalledWith({ siteId: draft.siteId });
  expect(drafts.insert).toHaveBeenCalledWith({
    id: newDraftId,
    siteId: draft.siteId,
    revision: 0,
    settings,
    createdAt: now,
  });
  expect(files.insert).toHaveBeenCalledWith([
    { ...entries[0], snapshotId: newDraftId },
  ]);
});
