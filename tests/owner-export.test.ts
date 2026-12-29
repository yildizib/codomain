import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { expect, it, vi } from "vitest";
import {
  changeOwnerExportRestriction,
  expireOwnerExports,
  failOwnerExport,
  listOwnerExports,
  listQueuedOwnerExports,
  prepareOwnerExport,
  readOwnerExportDownload,
  readOwnerExportMail,
  readQueuedOwnerExport,
  requestOwnerExport,
} from "../modules/operations/src/infrastructure/owner-export";
import {
  readOwnerExportPolicy,
  saveOwnerExportCooldown,
} from "../modules/operations/src/infrastructure/owner-export-policy";
import { OwnerExportPolicy1765756806850 } from "../modules/operations/src/infrastructure/migrations/1765756806850-owner-export-policy";
import { PrivateExportFiles } from "../modules/operations/src/infrastructure/private-export-files";
import { OwnerExport1765756806830 } from "../modules/operations/src/infrastructure/migrations/1765756806830-owner-export";
import { ArchiveReadyNotification1765756806840 } from "../modules/communications/src/infrastructure/migrations/1765756806840-archive-ready-notification";
import {
  readNotificationInbox,
  recordArchiveReadyNotification,
} from "../modules/communications/src/infrastructure/customer-notification-inbox";

it("preserves the request allowance, limits archive deadlines and queues ready mail transactionally", async () => {
  const accountId = crypto.randomUUID();
  const at = new Date("2026-12-16T10:00:00Z");
  const tomorrow = new Date("2026-12-17T10:00:00Z");
  const deletion = new Date("2026-12-16T14:00:00Z");
  const archiveId = crypto.randomUUID();
  const exports = {
    findOne: vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ requestedAt: at }),
    find: vi.fn(),
    findOneBy: vi.fn(),
    insert: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const recordJob = vi.fn();
  const manager = {
    queryRunner: { isTransactionActive: true },
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "OwnerExport"
        ? exports
        : options.name === "OwnerExportPolicy"
          ? { findBy: vi.fn().mockResolvedValue([]) }
          : { insert: recordJob },
  } as unknown as Parameters<typeof requestOwnerExport>[0];
  const request = await requestOwnerExport(manager, accountId, at);
  expect(request.status).toBe("queued");
  if (request.status !== "queued")
    throw new Error("Expected a queued request.");
  const { id } = request;
  expect(
    await requestOwnerExport(manager, accountId, new Date(at.getTime() + 1)),
  ).toEqual({ status: "cooldown", retryAt: tomorrow });
  expect(exports.insert).toHaveBeenCalledExactlyOnceWith({
    id,
    accountId,
    requestedAt: at,
    status: "queued",
  });
  const entry = {
    id,
    accountId,
    archiveId,
    expiresAt: tomorrow,
    requestedAt: at,
    status: "ready",
  };
  const preparation = {
    id,
    accountId,
    archiveId,
    includedSiteIds: [],
    originalDeadline: null,
  };
  expect(
    await prepareOwnerExport(manager, preparation, deletion, deletion),
  ).toBe(false);
  expect(await prepareOwnerExport(manager, preparation, at, deletion)).toBe(
    true,
  );
  expect(exports.update).toHaveBeenCalledWith(
    expect.objectContaining({ id, accountId, status: "queued" }),
    expect.objectContaining({
      status: "ready",
      expiresAt: deletion,
      archiveId,
    }),
  );
  expect(recordJob).toHaveBeenCalledTimes(2);
  exports.find.mockResolvedValue([entry]);
  exports.findOneBy.mockResolvedValue(entry);
  expect(await listQueuedOwnerExports(manager)).toEqual([entry]);
  expect(await readQueuedOwnerExport(manager, id)).toEqual(entry);
  await readOwnerExportMail(manager, "ready-mail", at);
  expect(exports.findOne).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        status: "ready",
        readyMailId: "ready-mail",
      }),
    }),
  );
  expect(
    await listOwnerExports(manager, accountId, deletion, deletion),
  ).toEqual([
    {
      id,
      status: "expired",
      requestedAt: at.toISOString(),
      expiresAt: deletion.toISOString(),
    },
  ]);
  expect(
    await readOwnerExportDownload(manager, accountId, id, deletion, deletion),
  ).toBeUndefined();
  expect(
    await readOwnerExportDownload(manager, accountId, id, deletion, at),
  ).toEqual({ archiveId, expiresAt: deletion });
  expect(exports.findOneBy).toHaveBeenLastCalledWith(
    expect.objectContaining({ id, accountId, status: "ready" }),
  );
  exports.findOneBy.mockResolvedValue(null);
  expect(
    await readOwnerExportDownload(manager, crypto.randomUUID(), id, null, at),
  ).toBeUndefined();
  const discard = vi.fn();
  await expireOwnerExports(manager, tomorrow, discard);
  expect(discard).toHaveBeenCalledExactlyOnceWith({ accountId, archiveId });
  expect(exports.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ id, archiveId }),
    { archiveId: null },
  );
  await failOwnerExport(manager, id);
  expect(exports.update).toHaveBeenLastCalledWith(
    { id, status: "queued" },
    { status: "failed" },
  );
});

it("stores an archive privately, refuses path escapes and scopes cleanup to the owner", async () => {
  const root = await mkdtemp(join(tmpdir(), "owner-export-fixture-"));
  try {
    const owner = crypto.randomUUID();
    const neighbor = crypto.randomUUID();
    const archive = crypto.randomUUID();
    const files = new PrivateExportFiles(root);
    await files.store(owner, archive, Readable.from(["owner zip"]));
    await files.store(neighbor, archive, Readable.from(["neighbor zip"]));
    await expect(
      files.store(owner, archive, Readable.from(["overwrite"])),
    ).rejects.toMatchObject({ code: "EEXIST" });
    await expect(files.openDownload(owner, "../archive")).rejects.toThrow(
      "Invalid private export archive ID",
    );
    expect(() => files.discardAccount("..")).toThrow(
      "Invalid private export account ID",
    );
    const download = await files.openDownload(owner, archive);
    expect(download?.size).toBe(9);
    expect(await download?.handle.readFile("utf8")).toBe("owner zip");
    await download?.handle.close();
    await files.discardAccount(owner);
    expect(await files.openDownload(owner, archive)).toBeUndefined();
    const untouched = await files.openDownload(neighbor, archive);
    expect(await untouched?.handle.readFile("utf8")).toBe("neighbor zip");
    await untouched?.handle.close();
    await files.discard(neighbor, archive);
    expect(await files.openDownload(neighbor, archive)).toBeUndefined();
  } finally {
    await rm(root, { recursive: true });
  }
});

it("collects interrupted export files without touching current or unrelated data", async () => {
  const root = await mkdtemp(join(tmpdir(), "owner-export-orphan-"));
  try {
    const owner = crypto.randomUUID();
    const archived = crypto.randomUUID();
    const orphan = crypto.randomUUID();
    const fresh = crypto.randomUUID();
    const path = join(root, owner);
    const files = new PrivateExportFiles(root);
    const checked: string[] = [];
    const check = async (
      accountId: string,
      archiveId: string,
      discard: () => Promise<void>,
    ) => {
      expect(accountId).toBe(owner);
      checked.push(archiveId);
      if (archiveId === orphan) await discard();
    };
    await files.discardOrphans(new Date(), check);
    await new PrivateExportFiles(join(root, "absent")).discardOrphans(
      new Date(),
      check,
    );
    await mkdir(join(root, "unrelated"));
    for (const id of [archived, orphan, fresh])
      await files.store(owner, id, Readable.from([id]));
    const pending = join(path, `.${crypto.randomUUID()}.pending`);
    const unrelated = join(path, "notes.txt");
    await writeFile(pending, "interrupted");
    await writeFile(unrelated, "retain");
    for (const old of [
      pending,
      join(path, `${archived}.zip`),
      join(path, `${orphan}.zip`),
      unrelated,
    ])
      await utimes(old, new Date(0), new Date(0));
    await files.discardOrphans(new Date(Date.now() - 60_000), check);
    expect(checked.toSorted()).toEqual([archived, orphan].toSorted());
    await expect(readFile(pending)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(unrelated, "utf8")).toBe("retain");
    expect(await readFile(join(path, `${archived}.zip`), "utf8")).toBe(
      archived,
    );
    expect(await readFile(join(path, `${fresh}.zip`), "utf8")).toBe(fresh);
    expect(await files.openDownload(owner, orphan)).toBeUndefined();
  } finally {
    await rm(root, { recursive: true });
  }
});

it("does not roll back existing export requests", async () => {
  const migration = new OwnerExport1765756806830();
  const exists = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const runner = {
    manager: { getRepository: () => ({ exists }) },
    createTable,
    dropTable,
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(createTable).toHaveBeenCalledWith(
    expect.objectContaining({ name: "operations_owner_export" }),
  );
  await expect(migration.down(runner)).rejects.toThrow(
    "existing customer export",
  );
  await migration.down(runner);
  expect(dropTable).toHaveBeenCalledExactlyOnceWith("operations_owner_export");
});

it("limits a regeneration to the original deadline and records policy changes with invalidation", async () => {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const oldDeadline = new Date("2026-12-16T18:00:00Z");
  const preparedAt = new Date("2026-12-16T16:00:00Z");
  const policy = {
    exists: vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false),
    findOneBy: vi.fn().mockResolvedValue(undefined),
    findBy: vi.fn().mockResolvedValue([
      { scope: "default", cooldownHours: 18 },
      {
        scope: accountId,
        cooldownHours: 12,
        accountRestricted: true,
        restrictedSiteIds: [siteId],
      },
    ]),
    upsert: vi.fn(),
  };
  const exports = {
    exists: vi.fn().mockResolvedValue(false),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const manager = {
    queryRunner: { isTransactionActive: true },
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "OwnerExportPolicy"
        ? policy
        : options.name === "OwnerExport"
          ? exports
          : { insert: vi.fn() },
  } as unknown as Parameters<typeof requestOwnerExport>[0];
  const migration = new OwnerExportPolicy1765756806850();
  const runner = {
    manager,
    createTable: vi.fn(),
    addColumn: vi.fn(),
    dropTable: vi.fn(),
    dropColumn: vi.fn(),
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  await expect(migration.down(runner)).rejects.toThrow(
    "existing requests or policies",
  );
  await migration.down(runner);
  expect(runner.dropColumn).toHaveBeenCalledWith(
    "operations_owner_export",
    "included_site_ids",
  );

  expect(await readOwnerExportPolicy(manager, accountId)).toEqual({
    cooldownHours: 12,
    accountRestricted: true,
    restrictedSiteIds: [siteId],
  });
  expect(await requestOwnerExport(manager, accountId, preparedAt)).toEqual({
    status: "restricted",
  });
  await expect(saveOwnerExportCooldown(manager, null, 0)).rejects.toThrow(
    "Invalid owner export cooldown",
  );
  await saveOwnerExportCooldown(manager, accountId, null);
  expect(policy.upsert).toHaveBeenCalledWith(
    { scope: accountId, accountId, cooldownHours: null },
    ["scope"],
  );

  expect(
    await changeOwnerExportRestriction(manager, accountId, siteId, true),
  ).toBe(true);
  expect(exports.update).toHaveBeenLastCalledWith(expect.any(Array), {
    status: "queued",
    readyMailId: null,
  });
  policy.findOneBy.mockResolvedValueOnce({ restrictedSiteIds: [siteId] });
  expect(
    await changeOwnerExportRestriction(manager, accountId, siteId, false),
  ).toBe(true);
  expect(policy.upsert).toHaveBeenLastCalledWith(
    { scope: accountId, accountId, restrictedSiteIds: [] },
    ["scope"],
  );
  expect(
    await changeOwnerExportRestriction(manager, accountId, siteId, false),
  ).toBe(false);
  expect(
    await changeOwnerExportRestriction(manager, accountId, null, true),
  ).toBe(true);
  expect(exports.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ accountId }),
    { status: "expired", readyMailId: null },
  );

  expect(
    await prepareOwnerExport(
      manager,
      {
        id,
        accountId,
        archiveId: crypto.randomUUID(),
        includedSiteIds: [],
        originalDeadline: oldDeadline,
      },
      preparedAt,
      null,
    ),
  ).toBe(true);
  expect(exports.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ id, status: "queued" }),
    expect.objectContaining({ expiresAt: oldDeadline, status: "ready" }),
  );
});

it("stores and reads an archive-ready notification without changing existing quota payloads", async () => {
  const migration = new ArchiveReadyNotification1765756806840();
  const archiveId = crypto.randomUUID();
  const accountId = crypto.randomUUID();
  const now = new Date("2026-12-16T10:00:00Z");
  const quota = { resource: "storage", threshold: 90 };
  const values = vi.fn().mockReturnThis();
  const query = {
    insert: vi.fn().mockReturnThis(),
    values,
    orIgnore: vi.fn().mockReturnThis(),
    returning: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue({ raw: [{ id: "inserted" }] }),
  };
  const existsBy = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const manager = {
    transaction: (_level: string, run: (transaction: unknown) => unknown) =>
      run(manager),
    getRepository: () => ({
      existsBy,
      findOneBy: vi.fn().mockResolvedValue(null),
      createQueryBuilder: () => query,
      countBy: vi.fn().mockResolvedValue(1),
      find: vi.fn().mockResolvedValue([
        {
          id: "archive",
          archiveId,
          quota: null,
          occurredAt: now,
          readAt: null,
        },
        { id: "quota", archiveId: null, quota, occurredAt: now, readAt: now },
      ]),
    }),
  } as unknown as Parameters<typeof readNotificationInbox>[0];
  const runner = {
    manager,
    addColumn: vi.fn(),
    changeColumn: vi.fn(),
    dropColumn: vi.fn(),
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  await expect(migration.down(runner)).rejects.toThrow(
    "existing archive notifications",
  );
  await migration.down(runner);
  expect(runner.dropColumn).toHaveBeenCalledWith(
    "communications_customer_notification",
    "archive_id",
  );
  expect(
    await recordArchiveReadyNotification(manager, {
      accountId,
      archiveId,
      occurredAt: now,
    }),
  ).toBe(true);
  expect(values).toHaveBeenCalledWith(
    expect.objectContaining({
      accountId,
      archiveId,
      sourceKey: `export:${archiveId}`,
    }),
  );
  expect(await readNotificationInbox(manager, accountId, now)).toEqual({
    unread: 1,
    notifications: [
      { id: "archive", archiveId, occurredAt: now.toISOString(), readAt: null },
      {
        id: "quota",
        quota,
        occurredAt: now.toISOString(),
        readAt: now.toISOString(),
      },
    ],
  });
});
