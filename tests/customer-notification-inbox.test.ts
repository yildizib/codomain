import { expect, it, vi } from "vitest";
import {
  readNotificationInbox,
  updateNotificationInbox,
} from "../modules/communications/src/infrastructure/customer-notification-inbox";
import {
  pruneSiteActivity,
  readSiteActivity,
} from "../modules/operations/src/infrastructure/site-activity";
import { prepareTrafficNoticeDelivery } from "../modules/usage/src/infrastructure/traffic-notices";
import { CustomerNotification1765756806720 } from "../modules/communications/src/infrastructure/migrations/1765756806720-customer-notification";
import { NotificationPreferences1765756806710 } from "../modules/communications/src/infrastructure/migrations/1765756806710-notification-preferences";
import { QuotaMail1765756806750 } from "../modules/communications/src/infrastructure/migrations/1765756806750-quota-mail";
import { NotificationRetention1765756806770 } from "../modules/communications/src/infrastructure/migrations/1765756806770-notification-retention";
import { TrafficNoticeDelivery1765756806730 } from "../modules/usage/src/infrastructure/migrations/1765756806730-traffic-notice-delivery";
import { McpTrafficNotice1765756806740 } from "../modules/usage/src/infrastructure/migrations/1765756806740-mcp-traffic-notice";
import {
  claimMcpStorageNotices,
  claimMcpTrafficNotices,
  pruneMcpTrafficNotices,
} from "../modules/usage/src/infrastructure/mcp-traffic-notice";
import { deliverNextDashboardTrafficNotice } from "../apps/worker/src/traffic-notification-delivery";
import { pruneNotifications } from "../modules/communications/src/infrastructure/customer-notification-inbox";

const now = new Date("2026-12-16T00:00:00Z");

it("returns only newly claimed MCP notices and selects the latest scope per threshold", async () => {
  const traffic = {
    find: vi.fn().mockResolvedValue([
      {
        scope: "account",
        ownerId: "owner",
        month: "2026-12",
        occurredAt: now,
        threshold: 80,
      },
      {
        scope: "site",
        ownerId: "site",
        month: "2026-12",
        occurredAt: now,
        threshold: 80,
      },
      {
        scope: "account",
        ownerId: "owner",
        month: "2026-12",
        occurredAt: now,
        threshold: 100,
      },
    ]),
  };
  const chain = {
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    orIgnore: vi.fn().mockReturnThis(),
    returning: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue({ raw: [{ threshold: 80 }] }),
  };
  const claims = { createQueryBuilder: () => chain, delete: vi.fn() };
  const storage = {
    find: vi.fn().mockResolvedValue([
      {
        siteId: null,
        occurredAt: now,
        threshold: 80,
        usedBytes: "80",
        limitBytes: "100",
      },
    ]),
  };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "TrafficNotice"
        ? traffic
        : options.name === "StorageNotice"
          ? storage
          : claims,
  } as unknown as Parameters<typeof claimMcpTrafficNotices>[0];
  const actor = { accountId: "owner", tokenId: "credential" };
  expect(await claimMcpTrafficNotices(manager, actor, now)).toMatchObject([
    { threshold: 80, scope: "site", siteId: "site" },
  ]);
  expect(chain.values).toHaveBeenCalledWith(
    [80, 100].map((threshold) => ({
      tokenId: actor.tokenId,
      resource: "traffic",
      day: "2026-12-16",
      threshold,
    })),
  );
  traffic.find.mockResolvedValueOnce([]);
  expect(await claimMcpTrafficNotices(manager, actor, now)).toEqual([]);
  expect(chain.execute).toHaveBeenCalledOnce();
  expect(await claimMcpStorageNotices(manager, actor, now)).toEqual([
    {
      scope: "pool",
      siteId: null,
      occurredAt: now.toISOString(),
      threshold: 80,
      usedBytes: "80",
      limitBytes: "100",
    },
  ]);
  expect(chain.values).toHaveBeenLastCalledWith([
    {
      tokenId: actor.tokenId,
      day: "2026-12-16",
      threshold: 80,
      resource: "storage",
    },
  ]);
  expect(storage.find).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ accountId: "owner" }),
    }),
  );
  await pruneMcpTrafficNotices(manager, now);
  expect(claims.delete).toHaveBeenCalledOnce();
});

it("applies dashboard preferences to traffic crossings before sending a refresh", async () => {
  const entry = {
    accountId: "owner",
    scope: "account",
    ownerId: "owner",
    month: "2026-12",
    occurredAt: now,
    usedBytes: "100",
    limitBytes: "100",
  };
  const traffic = {
    findOne: vi
      .fn()
      .mockResolvedValueOnce({ ...entry, threshold: 80 })
      .mockResolvedValueOnce({ ...entry, threshold: 100 }),
    update: vi.fn(),
  };
  const execute = vi.fn().mockResolvedValue({ raw: [{ id: "notice" }] });
  const values = vi.fn().mockReturnThis();
  const inbox = {
    createQueryBuilder: () => ({
      insert: vi.fn().mockReturnThis(),
      values,
      orIgnore: vi.fn().mockReturnThis(),
      returning: vi.fn().mockReturnThis(),
      execute,
    }),
    delete: vi.fn(),
  };
  const repositories = new Map<string, object>([
    ["TrafficNotice", traffic],
    ["CustomerNotification", inbox],
    ["QuotaNotificationMail", { insert: vi.fn() }],
    ["NotificationRetention", { findOneBy: vi.fn().mockResolvedValue(null) }],
    [
      "PasswordAccount",
      { findOne: vi.fn().mockResolvedValue({ language: "en" }) },
    ],
    [
      "CustomerNotificationPreference",
      { findOneBy: vi.fn().mockResolvedValue({ enabled: false }) },
    ],
  ]);
  const getRepository = ({ options }: { options: { name: string } }) =>
    repositories.get(options.name);
  const manager = {
    getRepository,
    transaction: (
      work: (transaction: { getRepository: typeof getRepository }) => unknown,
    ) => work({ getRepository }),
  } as unknown as Parameters<typeof deliverNextDashboardTrafficNotice>[0];
  const notify = vi.fn();
  expect(await deliverNextDashboardTrafficNotice(manager, now, notify)).toBe(
    true,
  );
  expect(execute).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
  expect(await deliverNextDashboardTrafficNotice(manager, now, notify)).toBe(
    true,
  );
  expect(values).toHaveBeenCalledWith(
    expect.objectContaining({
      sourceKey: "traffic:account:owner:2026-12:100",
      quota: expect.objectContaining({ threshold: 100, scope: "pool" }),
    }),
  );
  expect(notify).toHaveBeenCalledExactlyOnceWith("owner");
  await pruneNotifications(manager, now);
  expect(inbox.delete).toHaveBeenCalledOnce();
});

it("reads one inbox snapshot and applies changes only to visible rows for the owner", async () => {
  const countBy = vi.fn().mockResolvedValue(101);
  const find = vi
    .fn()
    .mockResolvedValue([
      { id: "entry", quota: {}, occurredAt: now, readAt: null },
    ]);
  const update = vi
    .fn()
    .mockResolvedValueOnce({ affected: 1 })
    .mockResolvedValue({ affected: 0 });
  const repository = { countBy, find, update };
  const getRepository = () => repository;
  const transaction = vi.fn(
    async (
      _: string,
      work: (manager: { getRepository: typeof getRepository }) => unknown,
    ) => work({ getRepository }),
  );
  const manager = { getRepository, transaction } as unknown as Parameters<
    typeof readNotificationInbox
  >[0];

  expect(await readNotificationInbox(manager, "owner", now)).toEqual({
    unread: 101,
    notifications: [
      { id: "entry", quota: {}, occurredAt: now.toISOString(), readAt: null },
    ],
  });
  expect(transaction).toHaveBeenCalledWith(
    "REPEATABLE READ",
    expect.any(Function),
  );
  expect(find).toHaveBeenCalledWith(
    expect.objectContaining({
      take: 50,
      where: expect.objectContaining({
        accountId: "owner",
        expiresAt: expect.anything(),
        deletedAt: expect.anything(),
      }),
    }),
  );
  expect(
    await updateNotificationInbox(
      manager,
      "owner",
      { action: "read-all" },
      now,
    ),
  ).toBe(true);
  expect(update).toHaveBeenLastCalledWith(
    expect.objectContaining({ accountId: "owner", readAt: expect.anything() }),
    { readAt: now },
  );
  expect(
    await updateNotificationInbox(
      manager,
      "owner",
      { action: "delete", id: "foreign" },
      now,
    ),
  ).toBe(false);
  expect(update).toHaveBeenLastCalledWith(
    expect.objectContaining({ accountId: "owner", id: "foreign" }),
    { deletedAt: now },
  );
});

it("reads recent owner activity without exposing the account identifier", async () => {
  const find = vi.fn().mockResolvedValue([
    {
      accountId: "owner",
      id: "activity",
      siteId: "site",
      channel: "mcp",
      action: "site.created",
      occurredAt: now,
    },
  ]);
  const remove = vi.fn();
  const manager = {
    getRepository: () => ({ find, delete: remove }),
  } as unknown as Parameters<typeof readSiteActivity>[0];
  expect(await readSiteActivity(manager, "owner", now)).toEqual([
    {
      id: "activity",
      siteId: "site",
      channel: "mcp",
      action: "site.created",
      outcome: "completed",
      occurredAt: now.toISOString(),
    },
  ]);
  expect(find).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        accountId: "owner",
        occurredAt: expect.objectContaining({
          value: new Date("2025-12-16T00:00:00Z"),
        }),
      },
      take: 100,
    }),
  );
  await pruneSiteActivity(manager, now);
  expect(remove).toHaveBeenCalledWith({
    occurredAt: expect.objectContaining({
      value: new Date("2025-12-16T00:00:00Z"),
    }),
  });
});

it("retries an unprepared traffic notice if preparation throws and does not mark it delivered", async () => {
  const key = {
    accountId: "owner",
    scope: "account",
    ownerId: "owner",
    month: "2026-12",
    threshold: 100,
  };
  const repository = {
    findOne: vi
      .fn()
      .mockResolvedValueOnce(key)
      .mockResolvedValueOnce(key)
      .mockResolvedValueOnce(null),
    update: vi.fn(),
  };
  const transactionManager = { getRepository: () => repository };
  const manager = {
    transaction: (work: (transaction: typeof transactionManager) => unknown) =>
      work(transactionManager),
  } as unknown as Parameters<typeof prepareTrafficNoticeDelivery>[0];
  const prepare = vi
    .fn()
    .mockRejectedValueOnce(new Error("preparation failed"));
  await expect(
    prepareTrafficNoticeDelivery(manager, now, prepare),
  ).rejects.toThrow("preparation failed");
  expect(repository.update).not.toHaveBeenCalled();
  expect(await prepareTrafficNoticeDelivery(manager, now, prepare)).toBe(true);
  expect(repository.update).toHaveBeenCalledWith(key, {
    deliveryPreparedAt: now,
  });
  expect(await prepareTrafficNoticeDelivery(manager, now, prepare)).toBe(false);
});

it.each([
  [new QuotaMail1765756806750(), "communications_quota_mail"],
  [
    new NotificationRetention1765756806770(),
    "communications_notification_retention",
  ],
  [new McpTrafficNotice1765756806740(), "usage_mcp_traffic_notice"],
  [
    new CustomerNotification1765756806720(),
    "communications_customer_notification",
  ],
  [
    new NotificationPreferences1765756806710(),
    "communications_customer_notification_preference",
  ],
] as const)(
  "preserves customer data when reversing a notification migration",
  async (migration, table) => {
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
      expect.objectContaining({ name: table }),
    );
    await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
    expect(dropTable).not.toHaveBeenCalled();
    await migration.down(runner);
    expect(dropTable).toHaveBeenCalledWith(table);
  },
);

it("adds a nullable processing marker to existing traffic notices", async () => {
  const migration = new TrafficNoticeDelivery1765756806730();
  const addColumn = vi.fn();
  const dropColumn = vi.fn();
  const runner = {
    addColumn,
    createIndex: vi.fn(),
    dropIndex: vi.fn(),
    dropColumn,
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(addColumn).toHaveBeenCalledWith(
    "usage_traffic_notice",
    expect.objectContaining({ name: "delivery_prepared_at", isNullable: true }),
  );
  await migration.down(runner);
  expect(dropColumn).toHaveBeenCalledWith(
    "usage_traffic_notice",
    "delivery_prepared_at",
  );
});
