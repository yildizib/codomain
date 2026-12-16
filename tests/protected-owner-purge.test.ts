import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { purgeOwnerAccounts } from "../apps/worker/src/site-deletion";
import { PrivateUploadFiles } from "../modules/content/src/infrastructure/private-upload-files";
import { OwnerDeletionPurge1765756806810 } from "../modules/operations/src/infrastructure/migrations/1765756806810-owner-deletion-purge";

vi.mock("../modules/content/dist/composition.js", async () => ({
  ...(await import("../modules/content/src/infrastructure/upload-schema")),
  ...(await import("../modules/content/src/infrastructure/site-draft")),
  ...(await import("../modules/content/src/infrastructure/upload-policy")),
}));
vi.mock(
  "../modules/identity/dist/composition.js",
  async () => import("../modules/identity/src/infrastructure/owner-deletion"),
);
vi.mock("../modules/operations/dist/composition.js", async () => ({
  ...(await import("../modules/operations/src/infrastructure/owner-deletion-ledger")),
  ...(await import("../modules/operations/src/infrastructure/delete-owner-activity")),
}));
vi.mock("../modules/publishing/dist/composition.js", async () => ({
  ...(await import("../modules/publishing/src/infrastructure/draft-links")),
  ...(await import("../modules/publishing/src/infrastructure/version-limit")),
}));
vi.mock(
  "../modules/sites/dist/composition.js",
  async () => import("../modules/sites/src/infrastructure/postgres-site-purge"),
);
vi.mock("../modules/usage/dist/composition.js", async () => ({
  ...(await import("../modules/usage/src/infrastructure/delete-owner-usage")),
  ...(await import("../modules/usage/src/infrastructure/mcp-admission-policy")),
}));

it("only purges a protected account claim and records success after scoped file and database cleanup", async () => {
  const accountId = crypto.randomUUID();
  const neighbor = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const entryId = crypto.randomUUID();
  const tokenId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const ledgerUpdate = vi.fn();
  const claim = vi
    .fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValue({ accountId });
  const accountLock = vi
    .fn()
    .mockResolvedValueOnce({ deletionStartedAt: null })
    .mockResolvedValue({ deletionStartedAt: new Date() });
  const erase = vi.fn();
  const repositories = new Map([
    [
      "OwnerDeletionLedger",
      {
        find: vi.fn().mockResolvedValue([{ id: entryId }]),
        findOne: claim,
        update: ledgerUpdate,
      },
    ],
    ["PasswordAccount", { findOne: accountLock }],
    ["McpCredential", { find: vi.fn().mockResolvedValue([{ id: tokenId }]) }],
    [
      "Site",
      { find: vi.fn().mockResolvedValue([{ id: siteId, state: "offline" }]) },
    ],
    ["SiteActivity", { find: vi.fn().mockResolvedValue([{ siteId }]) }],
    ["SiteDraft", { findOneBy: vi.fn().mockResolvedValue({ id: draftId }) }],
  ]);
  const database = {
    getRepository: ({ options: { name } }: { options: { name: string } }) => ({
      ...repositories.get(name),
      delete: (criteria: unknown) => erase(name, criteria),
      ...(name === "HostnameClaim" && { update: vi.fn() }),
    }),
    transaction: (run: (manager: unknown) => unknown) => run(database),
  } as unknown as Parameters<typeof purgeOwnerAccounts>[0];
  const root = await mkdtemp(join(tmpdir(), "protected-purge-fixture-"));
  try {
    const ownerPath = join(root, "verified", accountId);
    const neighborPath = join(root, "verified", neighbor);
    await mkdir(ownerPath, { recursive: true });
    await mkdir(neighborPath);
    const hash = "b".repeat(64);
    const ownerFile = join(ownerPath, hash);
    const neighborFile = join(neighborPath, hash);
    await writeFile(ownerFile, "owner");
    await writeFile(neighborFile, "neighbor");
    const files = new PrivateUploadFiles(root);
    const discard = (id: string) => files.discardVerifiedAccount(id);
    await purgeOwnerAccounts(database, discard);
    await expect(purgeOwnerAccounts(database, discard)).rejects.toThrow(
      "irreversible deletion claim",
    );
    expect(claim).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          state: "permanent",
          protectedAt: expect.objectContaining({ type: "not" }),
          purgedAt: expect.objectContaining({ type: "isNull" }),
        }),
        lock: { mode: "pessimistic_write" },
      }),
    );
    expect(ledgerUpdate).not.toHaveBeenCalled();
    expect(erase).not.toHaveBeenCalled();
    expect(await readFile(ownerFile, "utf8")).toBe("owner");
    await purgeOwnerAccounts(database, discard);
    expect(erase).toHaveBeenCalledWith("Site", { id: siteId });
    expect(erase).toHaveBeenCalledWith("VerifiedBlob", { accountId });
    for (const name of [
      "UploadPolicy",
      "VersionLimit",
      "PanelSessionLimit",
      "McpAdmissionPolicy",
    ])
      expect(erase).toHaveBeenCalledWith(name, { scope: accountId });
    expect(erase).toHaveBeenCalledWith("DraftLink", [
      { activeSiteId: siteId },
      { draftId },
    ]);
    expect(erase).toHaveBeenCalledWith("TrafficMonth", [
      { scope: "account", ownerId: accountId },
      { scope: "site", ownerId: expect.objectContaining({ value: [siteId] }) },
    ]);
    expect(erase).toHaveBeenLastCalledWith("PasswordAccount", accountId);
    expect(ledgerUpdate).toHaveBeenCalledExactlyOnceWith(entryId, {
      purgedAt: expect.any(Date),
    });
    await expect(readFile(ownerFile)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(neighborFile, "utf8")).toBe("neighbor");
  } finally {
    await rm(root, { recursive: true });
  }
});

it("guards rollback of completed purge records", async () => {
  const migration = new OwnerDeletionPurge1765756806810();
  const existsBy = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const addColumn = vi.fn();
  const dropColumn = vi.fn();
  const runner = {
    manager: { getRepository: () => ({ existsBy }) },
    addColumn,
    dropColumn,
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(addColumn).toHaveBeenCalledWith(
    "operations_owner_deletion_ledger",
    expect.objectContaining({ name: "purged_at", isNullable: true }),
  );
  await expect(migration.down(runner)).rejects.toThrow(
    "purge completion records",
  );
  expect(dropColumn).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropColumn).toHaveBeenCalledWith(
    "operations_owner_deletion_ledger",
    "purged_at",
  );
});
