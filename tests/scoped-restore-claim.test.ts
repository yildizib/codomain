import { expect, it, vi } from "vitest";
import {
  claimScopedRestoreAuthorization,
  hasScopedRestoreAuthorization,
  scopedRestoreRunMilliseconds,
} from "../modules/operations/src/infrastructure/scoped-restore-authorization";
import { ScopedRestoreClaim1765756807050 } from "../modules/operations/src/infrastructure/migrations/1765756807050-scoped-restore-claim";

const sessionDigest = "d".repeat(64);
const actor = { adminId: "admin", version: 2, sessionDigest };
const now = new Date("2026-12-16T10:00:00Z");

function fixture(row: { claimedAt: Date | null } | null) {
  const repository = {
    findOne: vi.fn().mockResolvedValue(row),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const manager = {
    getRepository: () => repository,
  } as unknown as Parameters<typeof claimScopedRestoreAuthorization>[0];
  return {
    repository,
    claim: () =>
      claimScopedRestoreAuthorization(manager, actor, "grant", "command", now),
  };
}

it("locks an unexpired exact grant to its first run with one bounded extension", async () => {
  const { repository, claim } = fixture({ claimedAt: null });
  expect(await claim()).toBe(true);
  expect(repository.findOne).toHaveBeenCalledWith({
    where: expect.objectContaining({
      id: "grant",
      adminId: "admin",
      adminVersion: 2,
      sessionDigest,
      commandDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
      expiresAt: expect.objectContaining({ _type: "moreThan", _value: now }),
    }),
    lock: { mode: "pessimistic_write" },
  });
  expect(repository.update).toHaveBeenCalledExactlyOnceWith(
    { id: "grant" },
    {
      claimedAt: now,
      expiresAt: new Date(now.getTime() + scopedRestoreRunMilliseconds),
    },
  );
});

it("allows a retry of the claimed command without extending its deadline again", async () => {
  const { repository, claim } = fixture({ claimedAt: new Date(0) });
  expect(await claim()).toBe(true);
  expect(repository.update).not.toHaveBeenCalled();
});

it("denies a missing, changed or expired grant", async () => {
  const { repository, claim } = fixture(null);
  expect(await claim()).toBe(false);
  expect(repository.update).not.toHaveBeenCalled();
});

it("checks the exact grant without claiming or locking it", async () => {
  const existsBy = vi.fn().mockResolvedValue(true);
  const manager = {
    getRepository: () => ({ existsBy }),
  } as unknown as Parameters<typeof hasScopedRestoreAuthorization>[0];
  expect(
    await hasScopedRestoreAuthorization(
      manager,
      actor,
      "grant",
      "command",
      now,
    ),
  ).toBe(true);
  expect(existsBy).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      id: "grant",
      adminId: "admin",
      adminVersion: 2,
      sessionDigest,
      expiresAt: expect.objectContaining({ _type: "moreThan", _value: now }),
    }),
  );
});

it("adds and removes only the claim time", async () => {
  const runner = { addColumn: vi.fn(), dropColumn: vi.fn() };
  const migration = new ScopedRestoreClaim1765756807050();
  type Runner = Parameters<typeof migration.up>[0];
  await migration.up(runner as unknown as Runner);
  expect(runner.addColumn).toHaveBeenCalledExactlyOnceWith(
    "operations_scoped_restore_authorization",
    expect.objectContaining({ name: "claimed_at", isNullable: true }),
  );
  await migration.down(runner as unknown as Runner);
  expect(runner.dropColumn).toHaveBeenCalledExactlyOnceWith(
    "operations_scoped_restore_authorization",
    "claimed_at",
  );
});
