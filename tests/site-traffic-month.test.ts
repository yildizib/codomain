import { expect, it, vi } from "vitest";
import { readSiteTrafficMonths } from "../modules/usage/src/infrastructure/traffic-accounting";

type Manager = Parameters<typeof readSiteTrafficMonths>[0];
const now = new Date("2027-03-15T10:00:00Z");
const zero = "00000000-0000-0000-0000-000000000000";

function database(policies: object[], months: object[]) {
  const policy = { find: vi.fn().mockResolvedValue(policies) };
  const month = { find: vi.fn().mockResolvedValue(months) };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "TrafficPolicy" ? policy : month,
  } as unknown as Manager;
  return { manager, policy, month };
}

it("reports each site's month with the default limit and its top-up in two queries", async () => {
  const { manager, policy, month } = database(
    [],
    [
      {
        ownerId: "a",
        confirmedBytes: "12",
        topUpBytes: "5",
      },
    ],
  );
  const result = await readSiteTrafficMonths(manager, "acct", ["a", "b"], now);
  expect(result).toEqual(
    new Map([
      ["a", { month: "2027-03", usedBytes: "12", limitBytes: "10000000005" }],
      ["b", { month: "2027-03", usedBytes: "0", limitBytes: "10000000000" }],
    ]),
  );
  expect(policy.find).toHaveBeenCalledOnce();
  expect(month.find).toHaveBeenCalledOnce();
});

it("applies the site, account and global policy precedence and the newest effective month", async () => {
  const { manager } = database(
    [
      {
        scope: "global",
        ownerId: zero,
        month: "2027-01",
        model: "hybrid",
        siteLimit: "100",
        poolLimit: "900",
      },
      {
        scope: "account",
        ownerId: "acct",
        month: "2027-02",
        model: null,
        siteLimit: "200",
        poolLimit: null,
      },
      {
        scope: "account",
        ownerId: "acct",
        month: "2027-01",
        model: null,
        siteLimit: "150",
        poolLimit: null,
      },
      {
        scope: "site",
        ownerId: "b",
        month: "2027-03",
        model: null,
        siteLimit: "300",
        poolLimit: null,
      },
    ],
    [],
  );
  const result = await readSiteTrafficMonths(manager, "acct", ["a", "b"], now);
  expect(result.get("a")?.limitBytes).toBe("200");
  expect(result.get("b")?.limitBytes).toBe("300");
});

it("has no per-site limit under the shared pool model and nothing to read without sites", async () => {
  const { manager, policy } = database(
    [
      {
        scope: "account",
        ownerId: "acct",
        month: "2027-01",
        model: "pool",
        siteLimit: null,
        poolLimit: "50",
      },
    ],
    [],
  );
  expect(
    (await readSiteTrafficMonths(manager, "acct", ["a"], now)).get("a"),
  ).toEqual({ month: "2027-03", usedBytes: "0", limitBytes: null });
  policy.find.mockClear();
  expect(await readSiteTrafficMonths(manager, "acct", [], now)).toEqual(
    new Map(),
  );
  expect(policy.find).not.toHaveBeenCalled();
});
