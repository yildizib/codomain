import { expect, it, vi } from "vitest";
import {
  claimSeoReport,
  finishSeoReport,
  readSeoReport,
  scheduleSeoReport,
} from "../modules/publishing/src/infrastructure/seo-report";
import { SeoReports1765756806640 } from "../modules/publishing/src/infrastructure/migrations/1765756806640-seo-reports";

it("coalesces requests, retries failures and fences results from expired claims", async () => {
  const versionId = crypto.randomUUID();
  const now = new Date("2026-12-15T10:00:00Z");
  const repository = {
    createQueryBuilder: vi.fn(),
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    orIgnore: vi.fn().mockReturnThis(),
    execute: vi.fn(),
    findOne: vi.fn(),
    findOneBy: vi.fn(),
    update: vi.fn(),
  };
  repository.createQueryBuilder.mockReturnValue(repository);
  const manager = {
    getRepository: () => repository,
    transaction: (run: (transaction: unknown) => unknown) => run(manager),
  } as unknown as Parameters<typeof claimSeoReport>[0];
  await scheduleSeoReport(manager, versionId, now);
  expect(repository.values).toHaveBeenCalledWith({
    versionId,
    status: "pending",
    nextAt: now,
    attempts: 0,
  });
  expect(repository.update).not.toHaveBeenCalled();
  await scheduleSeoReport(manager, versionId, now, true);
  expect(repository.update).toHaveBeenLastCalledWith(
    {
      versionId,
      status: expect.objectContaining({ value: ["completed", "failed"] }),
    },
    { status: "pending", nextAt: now, attempts: 0, claimId: null },
  );
  await readSeoReport(manager, versionId);
  expect(repository.findOneBy).toHaveBeenCalledWith({ versionId });
  expect(await claimSeoReport(manager, now)).toBeUndefined();
  repository.findOne.mockResolvedValueOnce({ versionId, attempts: 0 });
  const claim = await claimSeoReport(manager, now);
  expect(repository.findOne).toHaveBeenLastCalledWith(
    expect.objectContaining({
      lock: { mode: "pessimistic_write", onLocked: "skip_locked" },
    }),
  );
  expect(claim).toMatchObject({ versionId, attempts: 1 });
  expect(repository.update).toHaveBeenLastCalledWith(versionId, {
    claimId: claim?.claimId,
    attempts: 1,
    status: "running",
    nextAt: new Date("2026-12-15T10:10:00Z"),
  });
  if (!claim) throw new Error("Expected a claim.");
  repository.update.mockResolvedValueOnce({ affected: 0 });
  expect(await finishSeoReport(manager, claim, {}, now)).toBe(false);
  expect(repository.update).toHaveBeenLastCalledWith(
    { versionId, claimId: claim.claimId, status: "running" },
    { status: "completed", report: {}, analyzedAt: now, claimId: null },
  );
  repository.update.mockResolvedValue({ affected: 1 });
  expect(await finishSeoReport(manager, claim, undefined, now)).toBe(true);
  expect(repository.update.mock.lastCall?.[1]).toMatchObject({
    status: "pending",
    nextAt: new Date("2026-12-15T10:01:00Z"),
  });
  await finishSeoReport(manager, { ...claim, attempts: 3 }, undefined, now);
  expect(repository.update.mock.lastCall?.[1]).toMatchObject({
    status: "failed",
  });
  repository.findOne.mockResolvedValueOnce({ versionId, attempts: 3 });
  expect(await claimSeoReport(manager, now)).toBeUndefined();
  expect(repository.update).toHaveBeenLastCalledWith(versionId, {
    status: "failed",
    claimId: null,
  });
});

it("cascades version purges and refuses to roll back nonempty SEO storage", async () => {
  const migration = new SeoReports1765756806640();
  const exists = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const runner = {
    createTable: vi.fn(),
    dropTable: vi.fn(),
    manager: { getRepository: () => ({ exists }) },
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(runner.createTable).toHaveBeenCalledWith(
    expect.objectContaining({
      foreignKeys: [
        expect.objectContaining({
          referencedTableName: "publishing_site_version",
          onDelete: "CASCADE",
        }),
      ],
    }),
  );
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(runner.dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(runner.dropTable).toHaveBeenCalledWith("publishing_seo_report");
});
