import { expect, it, vi } from "vitest";
import { recordCommittedStorageNotices } from "../apps/worker/src/storage-notification-delivery";
import { crossedStorageThresholds } from "../modules/usage/src/domain/storage-thresholds";
import { StorageNotice1765756806760 } from "../modules/usage/src/infrastructure/migrations/1765756806760-storage-notice";
import { pruneStorageNotices } from "../modules/usage/src/infrastructure/storage-notice";

it("rearms on a fall below a threshold and only reports upward crossings", () => {
  expect(crossedStorageThresholds(79, 100, 100)).toEqual([80, 90, 100]);
  expect(crossedStorageThresholds(80, 90, 100)).toEqual([90]);
  expect(crossedStorageThresholds(90, 79, 100)).toEqual([]);
  expect(crossedStorageThresholds(79, 80, 100)).toEqual([80]);
  expect(crossedStorageThresholds(0, 0, 0)).toEqual([]);
});

it("uses committed storage bytes and delivers the required channels independently", async () => {
  const storage = vi.fn();
  const inbox = vi.fn().mockReturnThis();
  const mail = vi.fn();
  const repositories = new Map<string, object>([
    ["StorageNotice", { insert: storage }],
    [
      "CustomerNotificationPreference",
      { findOneBy: vi.fn().mockResolvedValue({ enabled: false }) },
    ],
    [
      "CustomerNotification",
      {
        createQueryBuilder: () => ({
          insert: vi.fn().mockReturnThis(),
          values: inbox,
          orIgnore: vi.fn().mockReturnThis(),
          returning: vi.fn().mockReturnThis(),
          execute: vi.fn().mockResolvedValue({ raw: [{}] }),
        }),
      },
    ],
    ["QuotaNotificationMail", { insert: mail }],
    [
      "NotificationRetention",
      { findOneBy: vi.fn().mockResolvedValue({ days: 30 }) },
    ],
  ]);
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      repositories.get(options.name),
  } as unknown as Parameters<typeof recordCommittedStorageNotices>[0];
  await recordCommittedStorageNotices(
    manager,
    { accountId: "owner", siteId: "site" },
    { accountUsed: 79, siteUsed: 80, growth: { account: 21, site: 0 } },
    { accountBytes: 100, siteBytes: null },
    new Date("2026-12-16T00:00:00Z"),
  );
  expect(storage).toHaveBeenCalledWith(
    [80, 90, 100].map((threshold) =>
      expect.objectContaining({
        accountId: "owner",
        siteId: null,
        threshold,
        usedBytes: "100",
        limitBytes: "100",
      }),
    ),
  );
  expect(inbox).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      quota: expect.objectContaining({
        resource: "storage",
        scope: "pool",
        threshold: 100,
      }),
    }),
  );
  expect(mail).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      quota: expect.objectContaining({
        resource: "storage",
        scope: "pool",
        threshold: 100,
      }),
    }),
  );
});

it("protects recorded storage threshold events when reversing the migration", async () => {
  const migration = new StorageNotice1765756806760();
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
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(createTable).toHaveBeenCalledWith(
    expect.objectContaining({ name: "usage_storage_notice" }),
  );
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropTable).toHaveBeenCalledWith("usage_storage_notice");
});

it("prunes storage source events after 90 days independently of activity", async () => {
  const remove = vi.fn();
  const manager = {
    getRepository: () => ({ delete: remove }),
  } as unknown as Parameters<typeof pruneStorageNotices>[0];
  await pruneStorageNotices(manager, new Date("2026-12-16T00:00:00Z"));
  expect(remove).toHaveBeenCalledWith({
    occurredAt: expect.objectContaining({
      value: new Date("2026-09-17T00:00:00Z"),
    }),
  });
});
