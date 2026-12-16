import { expect, it, vi } from "vitest";
import {
  preserveVersionHighWaterMark,
  readVersionHighWaterMarks,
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
