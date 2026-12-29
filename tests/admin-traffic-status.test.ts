import { expect, it, vi } from "vitest";
import { readAdminTraffic } from "../modules/usage/src/infrastructure/traffic-accounting";

type Manager = Parameters<typeof readAdminTraffic>[0];

function manager(policies: Record<string, object>, months: object[]) {
  const getRepository = (schema: { options: { name: string } }) =>
    schema.options.name === "TrafficPolicy"
      ? {
          findOne: vi.fn(
            async ({ where }: { where: { scope: string; ownerId: string } }) =>
              policies[`${where.scope}:${where.ownerId}`] ?? null,
          ),
        }
      : { find: vi.fn().mockResolvedValue(months) };
  return { getRepository } as unknown as Manager;
}
const now = new Date("2026-12-29T10:00:00.000Z");

it("reports each site's limit with its source for the current UTC month", async () => {
  const fake = manager(
    {
      "site:s1": { siteLimit: "500", model: null, poolLimit: null },
      "account:a": { siteLimit: "700", model: null, poolLimit: null },
    },
    [{ ownerId: "s1", confirmedBytes: "40", topUpBytes: "10" }],
  );
  const status = await readAdminTraffic(fake, "a", ["s1", "s2"], now);
  expect(status.month).toBe("2026-12");
  expect(status.account).toEqual({ limitBytes: 700n, source: "account" });
  expect(status.sites.get("s1")).toEqual({
    usedBytes: 40n,
    topUpBytes: 10n,
    limitBytes: 510n,
    source: "site",
  });
  expect(status.sites.get("s2")).toEqual({
    usedBytes: 0n,
    topUpBytes: 0n,
    limitBytes: 700n,
    source: "account",
  });
});

it("falls back to the global policy or built-in default and has no site limit in a pool", async () => {
  const defaults = await readAdminTraffic(manager({}, []), "a", ["s1"], now);
  expect(defaults.sites.get("s1")?.source).toBe("default");
  expect(defaults.sites.get("s1")?.limitBytes).toBe(10_000_000_000n);
  const pool = await readAdminTraffic(
    manager(
      { "account:a": { model: "pool", poolLimit: "9", siteLimit: null } },
      [],
    ),
    "a",
    ["s1"],
    now,
  );
  expect(pool.sites.get("s1")?.limitBytes).toBeNull();
  expect(
    (await readAdminTraffic(manager({}, []), "a", [], now)).sites.size,
  ).toBe(0);
});
