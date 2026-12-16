import { expect, it, vi } from "vitest";
import { reconcileRestoredSiteDeletions } from "../apps/worker/src/restore-site-deletions";

const { lockSiteCapacity } = vi.hoisted(() => ({ lockSiteCapacity: vi.fn() }));
vi.mock("../modules/usage/dist/composition.js", () => ({ lockSiteCapacity }));

const accountId = "70b86131-6ff2-48e0-99d9-3ebc358143ef";
const siteId = "87086131-6ff2-48e0-99d9-3ebc358143ef";
const snapshotId = "97086131-6ff2-48e0-99d9-3ebc358143ef";
const record = {
  name: `site-${siteId}.json`,
  data: { kind: "site", id: siteId },
};

function fixture() {
  const repositories = {
    Site: {
      findOne: vi.fn().mockResolvedValue({ accountId, state: "online" }),
      delete: vi.fn(),
    },
    SiteDraft: {
      findOneBy: vi.fn().mockResolvedValue({ id: snapshotId }),
      delete: vi.fn(),
    },
    DraftLink: { delete: vi.fn() },
    FileReference: {
      find: vi.fn().mockResolvedValue([{ accountId, snapshotId }]),
      findBy: vi.fn().mockResolvedValue([]),
      delete: vi.fn(),
    },
    SiteAddressChange: { delete: vi.fn() },
    HostnameClaim: { update: vi.fn(), delete: vi.fn() },
    SiteDeletionLedger: { update: vi.fn() },
  };
  const getRepository = vi.fn(
    ({ options }: { options: { name: keyof typeof repositories } }) =>
      repositories[options.name],
  );
  const manager = { getRepository } as unknown as Parameters<
    typeof reconcileRestoredSiteDeletions
  >[0];
  return { manager, repositories };
}

it("removes a permanently deleted site, retires its draft and releases capacity just once", async () => {
  const { manager, repositories } = fixture();
  const release = vi.fn();
  lockSiteCapacity.mockResolvedValue({ release });
  repositories.Site.findOne
    .mockResolvedValueOnce({ accountId, state: "online" })
    .mockResolvedValueOnce(null);
  await reconcileRestoredSiteDeletions(manager, [record, record]);
  expect(release).toHaveBeenCalledOnce();
  expect(repositories.Site.delete).toHaveBeenCalledExactlyOnceWith({
    id: siteId,
  });
  expect(repositories.SiteDraft.delete).toHaveBeenCalledExactlyOnceWith({
    siteId,
  });
  expect(repositories.DraftLink.delete).toHaveBeenCalledOnce();
  expect(repositories.FileReference.delete).toHaveBeenCalledOnce();
  expect(repositories.HostnameClaim.update).toHaveBeenCalledWith(
    { siteId, reserved: true },
    { siteId: null },
  );
});

it("refuses mismatched deletion IDs and file ownership", async () => {
  const { manager, repositories } = fixture();
  repositories.Site.findOne.mockResolvedValue({ accountId, state: "trash" });
  repositories.FileReference.find.mockResolvedValue([
    { accountId: siteId, snapshotId },
  ]);
  await expect(
    reconcileRestoredSiteDeletions(manager, [
      { ...record, name: "wrong.json" },
    ]),
  ).rejects.toThrow("Invalid protected");
  await expect(
    reconcileRestoredSiteDeletions(manager, [record]),
  ).rejects.toThrow("inconsistent ownership");
  expect(repositories.Site.delete).not.toHaveBeenCalled();
});
