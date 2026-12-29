import type { EntityManager } from "typeorm";
import { expect, it } from "vitest";
import { resolveSiteAddressChangeLimit } from "../src/infrastructure/site-address-limit";
import { resolveSiteSlotLimit } from "../src/infrastructure/site-capacity";
import { resolveStorageLimits } from "../src/infrastructure/storage-capacity";

type Row = Record<string, unknown>;
const repo = (rows: Row[]) => ({
  findOneBy: async (where: Row) =>
    rows.find((row) =>
      Object.entries(where).every(([key, value]) => row[key] === value),
    ) ?? null,
  findOneByOrFail: async () => rows[0],
  findBy: async () => rows,
});
const manager = (byName: Record<string, Row[]>) =>
  ({
    getRepository: (schema: { options: { name: string } }) =>
      repo(byName[schema.options.name] ?? []),
  }) as unknown as EntityManager;

it("resolves the site slot limit and its source", async () => {
  const platform = { SiteLimit: [{ id: 1, defaultLimit: 5 }] };
  expect(
    await resolveSiteSlotLimit(
      manager({ ...platform, SiteCapacity: [{ accountId: "a", override: 9 }] }),
      "a",
    ),
  ).toEqual({ value: 9, source: "account" });
  expect(
    await resolveSiteSlotLimit(
      manager({
        ...platform,
        SiteCapacity: [{ accountId: "a", override: null }],
      }),
      "a",
    ),
  ).toEqual({ value: 5, source: "default" });
  expect(await resolveSiteSlotLimit(manager(platform), "a")).toEqual({
    value: 5,
    source: "default",
  });
});

it("resolves storage with the account, platform or built-in source and the site cap", async () => {
  const account = { scope: "account", ownerId: "a", bytes: 7 };
  const site = { scope: "site", ownerId: "s", bytes: 3 };
  const platform = {
    scope: "platform",
    ownerId: "00000000-0000-0000-0000-000000000000",
    bytes: 4,
  };
  expect(
    await resolveStorageLimits(
      manager({ StorageLimit: [account, site] }),
      "a",
      "s",
    ),
  ).toEqual({ accountBytes: 7, accountSource: "account", siteBytes: 3 });
  expect(
    await resolveStorageLimits(
      manager({ StorageLimit: [platform] }),
      "a",
      null,
    ),
  ).toEqual({ accountBytes: 4, accountSource: "default", siteBytes: null });
  expect((await resolveStorageLimits(manager({}), "a", "s")).accountBytes).toBe(
    1_000_000_000,
  );
});

it("resolves the subdomain change limit and its source", async () => {
  expect(
    await resolveSiteAddressChangeLimit(
      manager({ SiteAddressLimit: [{ scope: "a", limit: 1 }] }),
      "a",
    ),
  ).toEqual({ value: 1, source: "account" });
  expect(
    await resolveSiteAddressChangeLimit(
      manager({ SiteAddressLimit: [{ scope: "default", limit: 8 }] }),
      "a",
    ),
  ).toEqual({ value: 8, source: "default" });
  expect(await resolveSiteAddressChangeLimit(manager({}), "a")).toEqual({
    value: 3,
    source: "default",
  });
});
