import { beforeEach, expect, it, vi } from "vitest";
import { reconcileRestoredRestrictions } from "../apps/worker/src/restore-restrictions";

const {
  saveOwnerSuspension,
  lockSiteForSuspension,
  saveSiteSuspension,
  saveAdministratorSiteDeletion,
} = vi.hoisted(() => ({
  saveOwnerSuspension: vi.fn(),
  lockSiteForSuspension: vi.fn(),
  saveSiteSuspension: vi.fn(),
  saveAdministratorSiteDeletion: vi.fn(),
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  saveOwnerSuspension,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  lockSiteForSuspension,
  saveSiteSuspension,
  saveAdministratorSiteDeletion,
}));

const accountId = "70b86131-6ff2-48e0-99d9-3ebc358143ef";
const siteId = "87086131-6ff2-48e0-99d9-3ebc358143ef";
const start = "2026-01-02T00:00:00.000Z";
const end = "2026-01-09T00:00:00.000Z";
const manager = {} as Parameters<typeof reconcileRestoredRestrictions>[0];
const suspension = (
  site: string | null,
  sequence: string,
  suspendedAt: string | null,
  endsAt: string | null,
) => ({
  data: {
    kind: "suspension",
    accountId,
    siteId: site,
    sequence,
    at: start,
    suspendedAt,
    endsAt,
  },
});
const deletion = (sequence: string, dueAt: string | null) => ({
  data: {
    kind: "administrator-site-deletion",
    accountId,
    siteId,
    sequence,
    at: start,
    dueAt,
  },
});

beforeEach(() => {
  vi.resetAllMocks();
});

it("replays the latest account and site suspensions and restores the independent deletion deadline", async () => {
  lockSiteForSuspension.mockResolvedValue({ id: siteId });
  await reconcileRestoredRestrictions(manager, [
    suspension(null, "3", null, null),
    suspension(siteId, "2", start, null),
    deletion("5", end),
    suspension(null, "1", start, end),
    deletion("4", null),
  ]);
  expect(saveOwnerSuspension).toHaveBeenCalledExactlyOnceWith(
    manager,
    accountId,
    null,
    null,
  );
  expect(lockSiteForSuspension).toHaveBeenCalledTimes(2);
  expect(lockSiteForSuspension).toHaveBeenCalledWith(
    manager,
    accountId,
    siteId,
  );
  expect(saveSiteSuspension).toHaveBeenCalledExactlyOnceWith(
    manager,
    siteId,
    new Date(start),
    null,
  );
  expect(saveAdministratorSiteDeletion).toHaveBeenCalledExactlyOnceWith(
    manager,
    siteId,
    new Date(end),
  );
});

it("never reassigns an absent or differently owned site", async () => {
  lockSiteForSuspension.mockResolvedValue(null);
  await reconcileRestoredRestrictions(manager, [deletion("2", end)]);
  expect(saveAdministratorSiteDeletion).not.toHaveBeenCalled();
});

it.each([
  { records: [suspension(siteId, "0", start, null)] },
  { records: [suspension(siteId, "1", "invalid", null)] },
  { records: [suspension(siteId, "1", null, end)] },
  {
    records: [
      suspension(siteId, "1", start, end),
      suspension(siteId, "1", null, null),
    ],
  },
])(
  "refuses malformed or ambiguous restriction evidence",
  async ({ records }) => {
    await expect(
      reconcileRestoredRestrictions(manager, records),
    ).rejects.toThrow("protected");
    expect(lockSiteForSuspension).not.toHaveBeenCalled();
    expect(saveOwnerSuspension).not.toHaveBeenCalled();
  },
);
