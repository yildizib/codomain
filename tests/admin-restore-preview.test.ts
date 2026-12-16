import { expect, it, vi } from "vitest";
import type { AdminAction } from "../contracts/src/admin";
import {
  findAdminRestorePreview,
  findMatchingAdminRestorePreview,
} from "../apps/api/src/admin-restore-preview";
import { writeScopedRestorePreview } from "../modules/operations/src/infrastructure/scoped-restore-preview-store";

const target = {
  scope: "version" as const,
  accountId: "89caf3f3-64bc-439d-a0e2-4605254ac062",
  siteId: "d67a996e-9af6-42ec-8fdc-91357d00bb43",
  versionId: "c97ad8f8-5f8f-46f5-8d75-7b49de1adce1",
};
const manifest = "a".repeat(64);
const digest = "b".repeat(64);
const preview = {
  target,
  point: "7b5781ed-d27c-42a4-b178-24b685bd3575",
  backupManifestSha256: manifest,
  previewSha256: digest,
  currentAccountPresent: null,
  sites: [],
};
const command: Extract<AdminAction, { kind: "scoped-restore" }> = {
  kind: "scoped-restore",
  target,
  backupManifestSha256: manifest,
  previewSha256: digest,
  reason: "Restore the reviewed version",
};

it("stores a preview only under its digest with a short Redis TTL", async () => {
  const redis = { set: vi.fn().mockResolvedValue("OK") };
  await writeScopedRestorePreview(redis, digest, JSON.stringify(preview));
  expect(redis.set).toHaveBeenCalledExactlyOnceWith(
    `codomain:admin:scoped-restore-preview:${digest}`,
    JSON.stringify(preview),
    "EX",
    900,
  );
});

it("rejects missing, expired, or differently keyed previews", async () => {
  const redis = { get: vi.fn().mockResolvedValue(null) };
  await expect(findAdminRestorePreview(redis, digest)).resolves.toBeUndefined();
  redis.get.mockResolvedValue(
    JSON.stringify({
      ...preview,
      expiresAt: new Date(Date.now() - 1).toISOString(),
    }),
  );
  await expect(findAdminRestorePreview(redis, digest)).resolves.toBeUndefined();
  redis.get.mockResolvedValue(
    JSON.stringify({
      ...preview,
      previewSha256: manifest,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }),
  );
  await expect(findAdminRestorePreview(redis, digest)).resolves.toBeUndefined();
});

it("accepts only the stored target and exact manifest for the selected preview", async () => {
  const stored = {
    ...preview,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  const redis = {
    get: vi
      .fn()
      .mockImplementation(async (key: string) =>
        key.endsWith(digest) ? JSON.stringify(stored) : null,
      ),
  };
  await expect(
    findMatchingAdminRestorePreview(redis, command),
  ).resolves.toEqual(stored);
  for (const changed of [
    { ...command, target: { ...target, accountId: target.siteId } },
    { ...command, target: { ...target, siteId: target.accountId } },
    { ...command, target: { ...target, versionId: target.accountId } },
    { ...command, backupManifestSha256: digest },
    { ...command, previewSha256: manifest },
  ]) {
    await expect(
      findMatchingAdminRestorePreview(redis, changed),
    ).resolves.toBeUndefined();
  }
});
