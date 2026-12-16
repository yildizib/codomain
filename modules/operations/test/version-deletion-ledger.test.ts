import type { EntityManager } from "typeorm";
import { expect, it, vi } from "vitest";
import {
  protectPendingVersionDeletions,
  recordPendingVersionDeletions,
} from "../src/infrastructure/version-deletion-ledger";

it("records the removed version number and reclaims references only after protected writes", async () => {
  const record = {
    accountId: "owner",
    siteId: "site",
    versionId: "version",
    versionNumber: 7,
    requestedAt: new Date(),
  };
  const repository = {
    insert: vi.fn(),
    find: vi.fn().mockResolvedValue([record]),
    findOne: vi.fn().mockResolvedValueOnce(record).mockResolvedValueOnce(null),
    update: vi.fn(),
  };
  const transaction = { getRepository: () => repository };
  const manager = {
    getRepository: () => repository,
    transaction: async (apply: (value: typeof transaction) => Promise<void>) =>
      apply(transaction),
  } as unknown as EntityManager;
  const owner = { accountId: record.accountId, siteId: record.siteId };
  await recordPendingVersionDeletions(
    manager,
    owner,
    [{ id: record.versionId, number: 7 }],
    record.requestedAt,
  );
  expect(repository.insert).toHaveBeenCalledExactlyOnceWith([record]);
  const write = vi.fn().mockRejectedValueOnce(new Error("witness unavailable"));
  const release = vi.fn();
  await expect(
    protectPendingVersionDeletions(manager, "/independent", write, release),
  ).rejects.toThrow("witness unavailable");
  expect(release).not.toHaveBeenCalled();
  expect(repository.update).not.toHaveBeenCalled();
  await protectPendingVersionDeletions(manager, "/independent", write, release);
  expect(write).toHaveBeenLastCalledWith(
    "/independent",
    "version-version.json",
    {
      kind: "version",
      ...owner,
      versionId: record.versionId,
      versionNumber: 7,
      at: record.requestedAt,
    },
  );
  expect(release).toHaveBeenCalledExactlyOnceWith(
    transaction,
    owner,
    record.versionId,
  );
  await protectPendingVersionDeletions(manager, "/independent", write, release);
  expect(release).toHaveBeenCalledOnce();
  expect(repository.update).toHaveBeenCalledOnce();
});
