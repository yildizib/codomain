import { expect, it, vi } from "vitest";
import { createSeoWorker } from "../apps/worker/src/seo-worker";

it("reads account-scoped snapshot references and retries missing verified bytes", async () => {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const blobId = crypto.randomUUID();
  const sha256 = "f".repeat(64);
  const updates = vi.fn().mockResolvedValue({ affected: 1 });
  const due = vi.fn().mockResolvedValueOnce(null).mockResolvedValue({
    versionId,
    attempts: 0,
  });
  const blobs = vi.fn().mockResolvedValue([{ id: blobId, sha256 }]);
  const references = vi
    .fn()
    .mockResolvedValue([{ path: "index.html", blobId }]);
  const version = vi
    .fn()
    .mockResolvedValue({ id: versionId, siteId, settings: {} });
  const site = vi.fn().mockResolvedValue({ accountId });
  const source = {
    getRepository: ({ options }: { options: { tableName: string } }) => {
      const tables: Record<string, object> = {
        publishing_seo_report: { findOne: due, update: updates },
        publishing_site_version: { findOneBy: version },
        sites_site: { findOneBy: site },
        sites_hostname_claim: {
          findOneBy: vi.fn().mockResolvedValue({ label: "fixture" }),
        },
        content_file_reference: { findBy: references },
        content_verified_blob: { findBy: blobs },
      };
      if (!tables[options.tableName])
        throw new Error(`Unexpected table ${options.tableName}`);
      return tables[options.tableName];
    },
    transaction: (run: (transaction: unknown) => unknown) => run(source),
  };
  const database = { manager: source } as unknown as Parameters<
    typeof createSeoWorker
  >[0];
  const files = {
    readVerified: vi
      .fn()
      .mockResolvedValue(Buffer.from("<title>Fixture</title>")),
  };
  const worker = createSeoWorker(database, files, "example.test");
  await worker();
  expect(updates).not.toHaveBeenCalled();
  await worker();
  expect(references).toHaveBeenCalledWith({
    accountId,
    siteId,
    snapshotId: versionId,
  });
  expect(files.readVerified).toHaveBeenCalledWith(
    accountId,
    sha256,
    expect.any(AbortSignal),
  );
  expect(updates.mock.lastCall?.[1]).toMatchObject({
    status: "completed",
    report: { rubric: 1, pages: [expect.objectContaining({ path: "/" })] },
  });
  blobs.mockResolvedValueOnce([]);
  await expect(worker()).rejects.toThrow(
    "could not read the verified snapshot",
  );
  expect(updates.mock.lastCall?.[1]).toMatchObject({ status: "pending" });
  expect(files.readVerified).toHaveBeenCalledTimes(1);
  site.mockResolvedValueOnce(null);
  await worker();
  expect(updates.mock.lastCall?.[1]).toMatchObject({ status: "pending" });
  expect(files.readVerified).toHaveBeenCalledTimes(1);
});
