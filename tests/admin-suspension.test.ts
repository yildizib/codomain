import { mkdtemp, readFile, readdir, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { changeAdminSuspension } from "../apps/api/src/admin-suspension";
import {
  isOwnerSuspended,
  lockVerifiedSiteOwner,
  lockVerifiedOwnerForSuspension,
  saveOwnerSuspension,
} from "../modules/identity/src/infrastructure/site-owner";
import {
  lockDraftLinkSite,
  lockOwnedActiveSite,
  lockSiteForSuspension,
  saveSiteSuspension,
} from "../modules/sites/src/infrastructure/site-schema";
import {
  readNotificationInbox,
  recordSuspensionNotification,
  readSuspensionRecipient,
} from "../modules/communications/src/infrastructure/customer-notification-inbox";
import { AccountSuspension1765756806900 } from "../modules/identity/src/infrastructure/migrations/1765756806900-account-suspension";
import { SiteSuspension1765756806910 } from "../modules/sites/src/infrastructure/migrations/1765756806910-site-suspension";
import { SuspensionNotification1765756806920 } from "../modules/communications/src/infrastructure/migrations/1765756806920-suspension-notification";
import { protectPendingSuspensionChanges } from "../modules/operations/src/infrastructure/suspension-ledger";
import { SuspensionLedger1765756806930 } from "../modules/operations/src/infrastructure/migrations/1765756806930-suspension-ledger";

const stores = vi.hoisted(() => ({
  admin: vi.fn(),
  owner: vi.fn(),
  site: vi.fn(),
  saveOwner: vi.fn(),
  saveSite: vi.fn(),
  audit: vi.fn(),
  notice: vi.fn(),
  intent: vi.fn(),
  recovery: vi.fn(),
}));

it("refuses to roll back suspension controls while their data exists", async () => {
  for (const [Migration, table] of [
    [AccountSuspension1765756806900, "identity_account"],
    [SiteSuspension1765756806910, "sites_site"],
    [
      SuspensionNotification1765756806920,
      "communications_customer_notification",
    ],
  ] as const) {
    const migration = new Migration();
    const existsBy = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false);
    const runner = {
      manager: { getRepository: () => ({ existsBy }) },
      addColumns: vi.fn(),
      dropColumns: vi.fn(),
    } as unknown as Parameters<typeof migration.up>[0];
    await migration.up(runner);
    expect(runner.addColumns).toHaveBeenCalledWith(table, expect.any(Array));
    await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
    expect(runner.dropColumns).not.toHaveBeenCalled();
    await migration.down(runner);
    expect(runner.dropColumns).toHaveBeenCalledWith(table, expect.any(Array));
  }
});
vi.mock("../modules/identity/dist/composition.js", () => ({
  lockActiveAdmin: stores.admin,
  lockVerifiedOwnerForSuspension: stores.owner,
  saveOwnerSuspension: stores.saveOwner,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  lockSiteForSuspension: stores.site,
  saveSiteSuspension: stores.saveSite,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  recordAdminAudit: stores.audit,
  recordCriticalIntent: stores.intent,
  recordSuspensionChange: stores.recovery,
}));
vi.mock("../modules/communications/dist/composition.js", () => ({
  recordSuspensionNotification: stores.notice,
}));

it("keeps account and site suspensions independent and audits the actual administrator after a scoped write", async () => {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const actor = { adminId: crypto.randomUUID(), version: 0 };
  const suspendedAt = new Date();
  const endsAt = new Date(Date.now() + 60_000).toISOString();
  const manager = {};
  const database = {
    transaction: (apply: (value: unknown) => unknown) => apply(manager),
  } as unknown as Parameters<typeof changeAdminSuspension>[0];
  const command = { accountId, siteId, reason: "Verify fixture access" };
  stores.admin.mockResolvedValueOnce(undefined).mockResolvedValue(actor);
  stores.owner
    .mockResolvedValueOnce(undefined)
    .mockResolvedValue({ suspendedAt });
  stores.site
    .mockResolvedValueOnce(undefined)
    .mockResolvedValue({ suspendedAt: null });
  stores.saveSite.mockResolvedValue({ affected: 1 });
  stores.saveOwner.mockResolvedValue({ affected: 1 });
  const change = (input: Parameters<typeof changeAdminSuspension>[2]) =>
    changeAdminSuspension(database, actor, input);
  expect(await change({ ...command, action: "lift" })).toBe("unauthorized");
  expect(await change({ ...command, action: "lift" })).toBe("not-found");
  expect(await change({ ...command, action: "lift" })).toBe("not-found");
  expect(await change({ ...command, action: "lift" })).toBe("unchanged");
  expect(stores.recovery).not.toHaveBeenCalled();
  expect(
    await change({
      ...command,
      action: "suspend",
      endsAt: new Date(0).toISOString(),
    }),
  ).toBe("invalid");
  expect(stores.audit).not.toHaveBeenCalled();
  expect(await change({ ...command, action: "suspend", endsAt })).toBe(
    "changed",
  );
  expect(stores.site).toHaveBeenLastCalledWith(manager, accountId, siteId);
  expect(stores.saveSite).toHaveBeenCalledExactlyOnceWith(
    manager,
    siteId,
    expect.any(Date),
    new Date(endsAt),
  );
  expect(stores.saveOwner).not.toHaveBeenCalled();
  expect(stores.audit).toHaveBeenLastCalledWith(
    manager,
    expect.objectContaining({
      actor: actor.adminId,
      action: "site.suspension.suspend",
      details: { ...command, previous: "clear", next: endsAt },
    }),
  );
  expect(
    await change({ accountId, reason: command.reason, action: "lift" }),
  ).toBe("changed");
  expect(stores.saveOwner).toHaveBeenCalledExactlyOnceWith(
    manager,
    accountId,
    null,
    null,
  );
  expect(stores.saveSite).toHaveBeenCalledTimes(1);
  expect(stores.recovery.mock.calls).toEqual([
    [
      manager,
      {
        accountId,
        siteId,
        suspendedAt: expect.any(Date),
        endsAt: new Date(endsAt),
        occurredAt: expect.any(Date),
      },
    ],
    [
      manager,
      {
        accountId,
        siteId: null,
        suspendedAt: null,
        endsAt: null,
        occurredAt: expect.any(Date),
      },
    ],
  ]);
  expect(stores.notice).toHaveBeenCalledExactlyOnceWith(manager, {
    accountId,
    suspensionId: expect.any(String),
    suspensionScope: "site",
    occurredAt: expect.any(Date),
  });
  expect(stores.intent).toHaveBeenCalledExactlyOnceWith(
    manager,
    stores.notice.mock.calls[0]?.[1].suspensionId,
    expect.any(Date),
  );
});

it("only marks suspension changes protected after independent storage succeeds, and retries an already written record", async () => {
  const migration = new SuspensionLedger1765756806930();
  const count = vi.fn().mockResolvedValueOnce(2).mockResolvedValue(0);
  const runner = {
    manager: { getRepository: () => ({ count }) },
    createTable: vi.fn(),
    dropTable: vi.fn(),
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(runner.dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(runner.dropTable).toHaveBeenCalledWith("operations_suspension_ledger");

  const accountId = crypto.randomUUID();
  const now = new Date();
  const suspension = {
    id: crypto.randomUUID(),
    sequence: "1",
    accountId,
    siteId: crypto.randomUUID(),
    suspendedAt: now,
    endsAt: null,
    occurredAt: now,
  };
  const lift = {
    ...suspension,
    id: crypto.randomUUID(),
    sequence: "2",
    suspendedAt: null,
  };
  const find = vi.fn().mockResolvedValue([suspension, lift]);
  const update = vi
    .fn()
    .mockRejectedValueOnce(new Error("Database unavailable"));
  const manager = {
    getRepository: () => ({ find, update }),
  } as unknown as Parameters<typeof protectPendingSuspensionChanges>[0];
  const verifyMount = vi
    .fn()
    .mockRejectedValueOnce(new Error("Mount unavailable"));
  const directory = await mkdtemp(join(tmpdir(), "codomain-suspension-"));
  try {
    await expect(
      protectPendingSuspensionChanges(manager, directory, verifyMount),
    ).rejects.toThrow("Mount unavailable");
    expect(await readdir(directory)).toEqual([]);
    expect(update).not.toHaveBeenCalled();
    await expect(
      protectPendingSuspensionChanges(manager, directory, verifyMount),
    ).rejects.toThrow("Database unavailable");
    expect(await readdir(directory)).toEqual([
      `suspension-${suspension.id}.json`,
    ]);
    await protectPendingSuspensionChanges(manager, directory, verifyMount);
    expect(find).toHaveBeenLastCalledWith(
      expect.objectContaining({ order: { sequence: "ASC" } }),
    );
    expect(update.mock.calls.map(([criteria]) => criteria.id)).toEqual([
      suspension.id,
      suspension.id,
      lift.id,
    ]);
    const recovered = await Promise.all(
      [suspension, lift].map(async ({ id }) =>
        JSON.parse(
          await readFile(join(directory, `suspension-${id}.json`), "utf8"),
        ),
      ),
    );
    expect(recovered).toEqual(
      [suspension, lift].map((entry) => ({
        kind: "suspension",
        sequence: entry.sequence,
        accountId,
        siteId: entry.siteId,
        suspendedAt: entry.suspendedAt?.toISOString() ?? null,
        endsAt: null,
        at: now.toISOString(),
      })),
    );
  } finally {
    for (const filename of await readdir(directory))
      await unlink(join(directory, filename));
    await rmdir(directory);
  }
});

it("denies suspended access at shared owner and site boundaries and releases only an elapsed suspension", async () => {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const now = new Date();
  const later = new Date(now.getTime() + 60_000);
  const laterOwner = {
    id: accountId,
    verifiedAt: now,
    deletionDueAt: null,
    suspendedAt: now,
    suspensionEndsAt: later,
  };
  const findOne = vi.fn().mockResolvedValue(laterOwner);
  const findOneByOrFail = vi.fn().mockResolvedValue({ label: "fixture" });
  const update = vi.fn();
  const manager = {
    getRepository: () => ({ findOne, findOneByOrFail, update }),
  } as unknown as Parameters<typeof lockVerifiedSiteOwner>[0];
  expect(isOwnerSuspended(laterOwner, now)).toBe(true);
  expect(isOwnerSuspended(laterOwner, later)).toBe(false);
  expect(
    isOwnerSuspended(
      {
        suspendedAt: null,
        suspensionCleanupPending: true,
      },
      later,
    ),
  ).toBe(true);
  expect(await lockVerifiedSiteOwner(manager, accountId)).toBe(false);
  findOne.mockResolvedValue({
    ...laterOwner,
    suspensionEndsAt: new Date(0),
    deletionDueAt: later,
  });
  expect(await lockVerifiedSiteOwner(manager, accountId)).toBe(false);
  findOne.mockResolvedValue({ ...laterOwner, suspensionEndsAt: new Date(0) });
  expect(await lockVerifiedSiteOwner(manager, accountId)).toBe(true);
  expect(
    await lockVerifiedOwnerForSuspension(manager, accountId),
  ).toMatchObject({ id: accountId });
  await saveOwnerSuspension(manager, accountId, now, later);
  expect(update).toHaveBeenLastCalledWith(accountId, {
    suspendedAt: now,
    suspensionEndsAt: later,
    suspensionCleanupPending: true,
  });

  const site = {
    id: siteId,
    state: "online",
    linkGeneration: 4,
    liveIndexing: true,
    suspendedAt: now,
  };
  findOne.mockResolvedValue(site);
  expect(await lockOwnedActiveSite(manager, accountId, siteId)).toBe(false);
  expect(await lockSiteForSuspension(manager, accountId, siteId)).toMatchObject(
    { id: siteId },
  );
  await saveSiteSuspension(manager, siteId, null, null);
  expect(update).toHaveBeenLastCalledWith(siteId, {
    suspendedAt: null,
    suspensionEndsAt: null,
  });
  expect(await lockDraftLinkSite(manager, accountId, siteId)).toBeUndefined();
  findOne.mockResolvedValue({
    ...site,
    suspendedAt: null,
    suspensionCleanupPending: true,
  });
  expect(await lockOwnedActiveSite(manager, accountId, siteId)).toBe(false);
  expect(await lockDraftLinkSite(manager, accountId, siteId)).toBeUndefined();
  expect(findOneByOrFail).not.toHaveBeenCalled();
  findOne.mockResolvedValue({ ...site, suspensionEndsAt: new Date(0) });
  expect(await lockOwnedActiveSite(manager, accountId, siteId)).toBe(true);
  expect(await lockDraftLinkSite(manager, accountId, siteId)).toEqual({
    label: "fixture",
    generation: 4,
    state: "online",
    liveIndexing: true,
  });
});

it("keeps the suspension notice scoped to its owner and its dispatch id", async () => {
  const accountId = crypto.randomUUID();
  const suspensionId = crypto.randomUUID();
  const occurredAt = new Date();
  const entry = {
    accountId,
    suspensionId,
    suspensionScope: "site" as const,
    occurredAt,
  };
  const findOne = vi
    .fn()
    .mockResolvedValue({ accountId, suspensionScope: "site" });
  const query = {
    values: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    orIgnore: vi.fn().mockReturnThis(),
    returning: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue({ raw: [{ id: "notice" }] }),
  };
  const manager = {
    transaction: (_level: string, apply: (value: unknown) => unknown) =>
      apply(manager),
    getRepository: () => ({
      findOne,
      findOneBy: vi.fn().mockResolvedValue(null),
      countBy: vi.fn().mockResolvedValue(1),
      find: vi
        .fn()
        .mockResolvedValue([{ ...entry, id: "notice", readAt: null }]),
      createQueryBuilder: () => query,
    }),
  } as unknown as Parameters<typeof readNotificationInbox>[0];
  expect(await recordSuspensionNotification(manager, entry)).toBe(true);
  expect(query.values).toHaveBeenCalledWith(
    expect.objectContaining({
      ...entry,
      sourceKey: `suspension:${suspensionId}`,
    }),
  );
  expect(await readSuspensionRecipient(manager, suspensionId)).toEqual({
    accountId,
    suspensionScope: "site",
  });
  expect(findOne).toHaveBeenCalledWith(
    expect.objectContaining({ where: { suspensionId } }),
  );
  expect(await readNotificationInbox(manager, accountId, occurredAt)).toEqual({
    unread: 1,
    notifications: [
      {
        id: "notice",
        occurredAt: occurredAt.toISOString(),
        readAt: null,
        suspensionScope: "site",
      },
    ],
  });
});
