import { expect, it, vi } from "vitest";
import { resetDraftVersion } from "../modules/publishing/src/infrastructure/reset-draft";
import { changeVersionLifecycle } from "../modules/publishing/src/infrastructure/version-lifecycle";

const fixture = () => {
  const draft = {
    siteId: crypto.randomUUID(),
    accountId: crypto.randomUUID(),
    snapshotId: crypto.randomUUID(),
    settings: {},
    revision: 1,
  };
  const target = {
    id: crypto.randomUUID(),
    settings: {},
    number: 1,
    trashExpiresAt: null,
  };
  const live = { ...target, id: crypto.randomUUID(), number: 2 };
  const state = {
    siteId: draft.siteId,
    lastVersionNumber: 2,
    versionLimit: 2,
    appliedVersionLimit: 2,
    liveVersionId: live.id,
  };
  const versions = {
    findOneBy: vi.fn().mockResolvedValue(target),
    findOne: vi.fn(),
    findBy: vi.fn().mockResolvedValue([target, live]),
    countBy: vi.fn().mockResolvedValue(2),
    update: vi.fn(),
    insert: vi.fn(),
    delete: vi.fn(),
  };
  const sites = {
    findOneBy: vi.fn().mockResolvedValue(state),
    upsert: vi.fn(),
  };
  const links = { update: vi.fn().mockResolvedValue({ affected: 1 }) };
  const repositories = {
    SiteVersion: versions,
    PublishingSite: sites,
    DraftLink: links,
  };
  const manager = {
    getRepository: ({
      options,
    }: {
      options: { name: keyof typeof repositories };
    }) => repositories[options.name],
  } as unknown as Parameters<typeof resetDraftVersion>[0];
  return {
    draft,
    target,
    live,
    state,
    versions,
    sites,
    links,
    manager,
    now: new Date(),
  };
};

it("refuses to save when its normal retention victim is the selected reset version", async () => {
  const { draft, target, versions, sites, links, manager, now } = fixture();
  const freeze = vi.fn();
  const reset = vi.fn().mockResolvedValue("replacement");
  const snapshot = vi.fn().mockResolvedValue({ fingerprint: "new", freeze });
  const ports = { reset, snapshot };
  const command = {
    target: { kind: "version", versionId: target.id },
  } as const;
  await expect(
    resetDraftVersion(manager, draft, command, 0, now, ports),
  ).resolves.toEqual({ status: "decision-required" });
  await expect(
    resetDraftVersion(
      manager,
      draft,
      { ...command, decision: { action: "cancel" } },
      0,
      now,
      ports,
    ),
  ).resolves.toEqual({ status: "cancelled" });
  await expect(
    resetDraftVersion(
      manager,
      draft,
      {
        ...command,
        decision: { action: "save", description: "Preserve draft" },
      },
      0,
      now,
      ports,
    ),
  ).resolves.toEqual({ status: "target-would-be-evicted" });
  expect(versions.insert).not.toHaveBeenCalled();
  expect(versions.update).not.toHaveBeenCalled();
  expect(sites.upsert).not.toHaveBeenCalled();
  expect(freeze).not.toHaveBeenCalled();
  expect(reset).not.toHaveBeenCalled();
  expect(links.update).not.toHaveBeenCalled();
  await expect(
    resetDraftVersion(
      manager,
      draft,
      { ...command, decision: { action: "discard" } },
      0,
      now,
      ports,
    ),
  ).resolves.toEqual({ status: "reset", draftId: "replacement" });
  expect(reset).toHaveBeenCalledExactlyOnceWith(
    manager,
    expect.objectContaining({ snapshotId: draft.snapshotId }),
    target,
    now,
  );
  expect(links.update).toHaveBeenCalledTimes(1);
});

it("resolves latest, live and empty targets under the same lock and rejects an invalid save without replacing the draft", async () => {
  const { draft, live, target, versions, manager, now } = fixture();
  const snapshot = vi
    .fn()
    .mockResolvedValue({ fingerprint: "new", freeze: vi.fn() });
  const reset = vi.fn().mockResolvedValue("new-draft");
  const ports = { reset, snapshot };
  versions.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(target);
  await expect(
    resetDraftVersion(
      manager,
      draft,
      { target: { kind: "latest" } },
      0,
      now,
      ports,
    ),
  ).resolves.toEqual({ status: "target-not-found" });
  snapshot.mockResolvedValueOnce(undefined);
  await expect(
    resetDraftVersion(
      manager,
      draft,
      { target: { kind: "latest" } },
      0,
      now,
      ports,
    ),
  ).resolves.toEqual({ status: "target-not-found" });
  snapshot.mockResolvedValueOnce(undefined);
  await expect(
    resetDraftVersion(
      manager,
      draft,
      {
        target: { kind: "empty" },
        decision: { action: "save", description: "No index" },
      },
      0,
      now,
      ports,
    ),
  ).resolves.toEqual({ status: "missing-index" });
  expect(reset).not.toHaveBeenCalled();
  versions.findOneBy.mockResolvedValueOnce(live);
  await expect(
    resetDraftVersion(
      manager,
      { ...draft, revision: 0 },
      { target: { kind: "live" } },
      0,
      now,
      ports,
    ),
  ).resolves.toEqual({ status: "reset", draftId: "new-draft" });
  expect(versions.findOneBy).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: live.id }),
  );
});

it("protects live and retained versions, checks restore capacity and purges batches atomically", async () => {
  const { draft, target, live, versions, sites, manager, now } = fixture();
  const expires = new Date(now.getTime() + 5_000);
  const release = vi.fn();
  const command = (input: Parameters<typeof changeVersionLifecycle>[2]) =>
    changeVersionLifecycle(manager, draft.siteId, input, now, release);
  versions.findBy
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([live])
    .mockResolvedValueOnce([target]);
  await expect(
    command({ action: "trash", versionId: target.id }),
  ).resolves.toEqual({ status: "not-found" });
  await expect(
    command({ action: "trash", versionId: live.id }),
  ).resolves.toEqual({ status: "live-version" });
  await expect(
    command({ action: "purge", versionIds: [target.id] }),
  ).resolves.toEqual({ status: "not-in-trash" });
  const trashed = { ...target, trashExpiresAt: expires };
  versions.findBy.mockResolvedValue([trashed]);
  await expect(
    command({ action: "purge", versionIds: [target.id], expiredOnly: true }),
  ).resolves.toEqual({ status: "not-in-trash" });
  await expect(
    command({ action: "restore", versionId: target.id }),
  ).resolves.toEqual({ status: "version-limit" });
  versions.countBy.mockResolvedValueOnce(1);
  await expect(
    command({ action: "restore", versionId: target.id }),
  ).resolves.toEqual({ status: "restored" });
  expect(versions.update).toHaveBeenLastCalledWith(
    { siteId: draft.siteId, id: target.id },
    { trashExpiresAt: null, previewRevoked: true },
  );
  expect(release).not.toHaveBeenCalled();
  await expect(
    command({ action: "purge", versionIds: [target.id] }),
  ).resolves.toEqual({ status: "purged" });
  expect(release).toHaveBeenCalledExactlyOnceWith(
    [target.id],
    [{ id: target.id, number: target.number }],
  );
  expect(sites.upsert).toHaveBeenCalledTimes(1);
  expect(versions.delete).toHaveBeenCalledTimes(1);
});
