import type { EntityManager } from "typeorm";
import { expect, it, vi } from "vitest";
import { readLiveVersionNumbers } from "../src/infrastructure/admin-live-versions";
import {
  readVersionLimit,
  resolveVersionLimit,
} from "../src/infrastructure/version-limit";

function fake(rows: object[]) {
  const findBy = vi.fn().mockResolvedValue(rows);
  const find = vi.fn().mockResolvedValue(rows);
  return {
    findBy,
    find,
    manager: {
      getRepository: () => ({ find, findBy }),
    } as unknown as EntityManager,
  };
}

it("maps live version numbers by site and ignores sites without one", async () => {
  const versions = [{ id: "v1", number: 7 }];
  const calls: object[][] = [
    [
      { siteId: "a", liveVersionId: "v1" },
      { siteId: "b", liveVersionId: null },
    ],
    versions,
  ];
  const repository = {
    find: vi.fn().mockImplementation(async () => calls.shift()),
  };
  const manager = {
    getRepository: () => repository,
  } as unknown as EntityManager;
  expect(await readLiveVersionNumbers(manager, ["a", "b"])).toEqual(
    new Map([["a", 7]]),
  );
  expect((await readLiveVersionNumbers(manager, [])).size).toBe(0);
  expect(repository.find).toHaveBeenCalledTimes(2);
});

it.each([
  [
    [
      { scope: "acc", value: 5 },
      { scope: "default", value: 9 },
    ],
    5,
    "account",
  ],
  [[{ scope: "default", value: 9 }], 9, "default"],
  [[], undefined, "default"],
])("resolves the version limit source for %j", async (rows, value, source) => {
  const { manager } = fake(rows);
  expect(await resolveVersionLimit(manager, "acc")).toEqual({ value, source });
  expect(await readVersionLimit(manager, "acc")).toBe(value);
});
