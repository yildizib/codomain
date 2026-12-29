import type { EntityManager } from "typeorm";
import { expect, it, vi } from "vitest";
import {
  countAdminSites,
  listAdminSites,
} from "../src/infrastructure/admin-sites";

const now = new Date("2026-12-29T00:00:00.000Z");

function fake(sitesRows: object[], claims: object[] = []) {
  const find = vi.fn().mockResolvedValue(sitesRows);
  const findBy = vi.fn().mockResolvedValue(claims);
  const manager = {
    getRepository: (schema: { options: { name: string } }) =>
      schema.options.name === "HostnameClaim" ? { findBy } : { find },
  } as unknown as EntityManager;
  return { manager, find, findBy };
}

it("counts only online and offline sites per account and skips empty input", async () => {
  const { manager, find } = fake([
    { accountId: "a" },
    { accountId: "a" },
    { accountId: "b" },
  ]);
  expect(await countAdminSites(manager, ["a", "b", "c"])).toEqual(
    new Map([
      ["a", 2],
      ["b", 1],
    ]),
  );
  expect(find.mock.calls[0]?.[0].select).toEqual({ accountId: true });
  const none = fake([]);
  expect((await countAdminSites(none.manager, [])).size).toBe(0);
  expect(none.find).not.toHaveBeenCalled();
});

it("lists detail fields only, hides purging sites and flags suspension", async () => {
  const { manager, find } = fake(
    [
      {
        id: "s1",
        name: "Blog",
        state: "online",
        suspendedAt: new Date("2026-12-01"),
        suspensionEndsAt: null,
      },
      { id: "s2", name: "Docs", state: "trash" },
      { id: "s3", name: "NoClaim", state: "offline" },
    ],
    [
      { siteId: "s1", label: "blog" },
      { siteId: "s2", label: "docs" },
    ],
  );
  const sites = await listAdminSites(manager, "a", now);
  expect(sites).toEqual([
    { id: "s1", name: "Blog", state: "online", label: "blog", suspended: true },
    { id: "s2", name: "Docs", state: "trash", label: "docs", suspended: false },
  ]);
  const where = find.mock.calls[0]?.[0].where;
  expect(where.accountId).toBe("a");
  expect(JSON.stringify(sites)).not.toMatch(/draft|preview|token/i);
});
