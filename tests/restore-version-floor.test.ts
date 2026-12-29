import { expect, it, vi } from "vitest";
import {
  preserveVersionHighWaterMark,
  readRetiredVersionFloor,
  readVersionHighWaterMarks,
  retireVersionCounter,
} from "../modules/publishing/src/infrastructure/restore-version-floor";

it("captures counters for legacy version rows and preserves the highest selected number", async () => {
  const state = {
    siteId: "present",
    lastVersionNumber: 4,
    liveVersionId: "selected",
  };
  const publishing = {
    find: vi.fn().mockResolvedValue([state]),
    findOneBy: vi.fn().mockResolvedValue(state),
    upsert: vi.fn(),
  };
  const versions = {
    find: vi.fn().mockResolvedValue([
      { siteId: "present", number: 3 },
      { siteId: "legacy", number: 6 },
      { siteId: "legacy", number: 5 },
    ]),
  };
  const getRepository = ({ options }: { options: { name: string } }) =>
    options.name === "PublishingSite" ? publishing : versions;
  const manager = { getRepository } as unknown as Parameters<
    typeof readVersionHighWaterMarks
  >[0];

  await expect(readVersionHighWaterMarks(manager)).resolves.toEqual(
    new Map([
      ["present", 4],
      ["legacy", 6],
    ]),
  );
  await preserveVersionHighWaterMark(manager, "present", 2);
  expect(publishing.upsert).not.toHaveBeenCalled();
  await preserveVersionHighWaterMark(manager, "present", 9);
  expect(publishing.upsert).toHaveBeenCalledExactlyOnceWith(
    { ...state, lastVersionNumber: 9 },
    ["siteId"],
  );
});

it("keeps the last number of a removed site that has published", async () => {
  const retired = {
    findOneBy: vi.fn().mockResolvedValue({ lastVersionNumber: 10 }),
    upsert: vi.fn(),
  };
  const publishing = {
    findOneBy: vi
      .fn()
      .mockResolvedValueOnce({ siteId: "removed", lastVersionNumber: 10 })
      .mockResolvedValueOnce({ siteId: "empty", lastVersionNumber: 0 }),
  };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "RetiredSite" ? retired : publishing,
  } as unknown as Parameters<typeof retireVersionCounter>[0];
  await retireVersionCounter(manager, {
    accountId: "owner",
    siteId: "removed",
  });
  await retireVersionCounter(manager, { accountId: "owner", siteId: "empty" });
  expect(retired.upsert).toHaveBeenCalledExactlyOnceWith(
    { siteId: "removed", accountId: "owner", lastVersionNumber: 10 },
    ["siteId"],
  );
  await expect(readRetiredVersionFloor(manager, "removed")).resolves.toBe(10);
  retired.findOneBy.mockResolvedValue(null);
  await expect(readRetiredVersionFloor(manager, "never")).resolves.toBe(0);
});
