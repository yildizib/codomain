import type { EntityManager, FindOperator } from "typeorm";
import { expect, it, vi } from "vitest";
import {
  escapeLike,
  listAdminCustomers,
  readAdminCustomer,
  readAdminEmails,
} from "../src/infrastructure/admin-customers";

const now = new Date("2026-12-29T12:00:00.000Z");
const row = (id: string, extra: object = {}) => ({
  id,
  email: `${id}@example.test`,
  acceptedAt: new Date("2026-12-01T00:00:00.000Z"),
  verifiedAt: new Date("2026-12-01T00:01:00.000Z"),
  deletionDueAt: null,
  suspendedAt: null,
  suspensionEndsAt: null,
  suspensionCleanupPending: false,
  ...extra,
});
function manager(find: unknown[] = [], findOne: unknown = null) {
  const repository = {
    find: vi.fn().mockResolvedValue(find),
    findOne: vi.fn().mockResolvedValue(findOne),
  };
  return {
    repository,
    manager: {
      getRepository: () => repository,
    } as unknown as EntityManager,
  };
}

it("escapes LIKE wildcards and the escape character", () => {
  expect(escapeLike(String.raw`a%b_c\d`)).toBe(String.raw`a\%b\_c\\d`);
});

it("searches by escaped email text and reads one extra row to find the next page", async () => {
  const { manager: fake, repository } = manager([row("a"), row("b"), row("c")]);
  const page = await listAdminCustomers(
    fake,
    { search: "100%_", limit: 2 },
    now,
  );
  expect(page.customers.map(({ id }) => id)).toEqual(["a", "b"]);
  expect(page.next).toEqual({
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    id: "b",
  });
  const options = repository.find.mock.calls[0]?.[0];
  expect(options.take).toBe(3);
  expect(options.order).toEqual({ acceptedAt: "DESC", id: "DESC" });
  const pattern = (options.where[0].email as FindOperator<string>).value;
  expect(pattern).toBe(String.raw`%100\%\_%`);
});

it("returns no cursor on the last page and keys the next page on time and id", async () => {
  const { manager: fake, repository } = manager([row("a")]);
  const cursor = { createdAt: new Date("2026-12-02T00:00:00.000Z"), id: "z" };
  const page = await listAdminCustomers(fake, { cursor, limit: 5 }, now);
  expect(page.next).toBeNull();
  const where = repository.find.mock.calls[0]?.[0].where;
  expect(where).toHaveLength(2);
  expect(where[1]).toMatchObject({ acceptedAt: cursor.createdAt });
});

it.each([
  [{ deletionDueAt: new Date("2027-01-01") }, "pending-deletion"],
  [{ verifiedAt: null }, "unverified"],
  [
    { suspendedAt: new Date("2026-12-10"), suspensionEndsAt: null },
    "suspended",
  ],
  [
    {
      suspendedAt: new Date("2026-12-10"),
      suspensionEndsAt: new Date("2026-12-11"),
    },
    "active",
  ],
  [{ suspensionCleanupPending: true }, "suspended"],
  [
    {
      deletionDueAt: new Date("2027-01-01"),
      suspendedAt: new Date("2026-12-10"),
    },
    "pending-deletion",
  ],
])("derives the state of %j as %s", async (extra, state) => {
  const { manager: fake } = manager([], row("a", extra));
  expect((await readAdminCustomer(fake, "a", now))?.state).toBe(state);
});

it("filters every state without losing the account lifecycle rules", async () => {
  for (const state of [
    "active",
    "suspended",
    "pending-deletion",
    "unverified",
  ] as const) {
    const { manager: fake, repository } = manager([]);
    await listAdminCustomers(fake, { state, limit: 1 }, now);
    const where = repository.find.mock.calls[0]?.[0].where as object[];
    expect(where.length).toBeGreaterThan(0);
    if (state !== "pending-deletion")
      for (const clause of where)
        expect(clause).toHaveProperty("deletionDueAt");
  }
});

it("reports a missing account and only resolves valid administrator ids", async () => {
  const { manager: missing } = manager();
  expect(await readAdminCustomer(missing, "a", now)).toBeUndefined();
  const id = "70b86131-6ff2-48e0-99d9-3ebc358143ef";
  const { manager: fake, repository } = manager([
    { id, email: "op@example.test" },
  ]);
  expect(await readAdminEmails(fake, ["host-cli", id, id])).toEqual(
    new Map([[id, "op@example.test"]]),
  );
  expect(repository.find).toHaveBeenCalledTimes(1);
  const none = manager();
  expect(await readAdminEmails(none.manager, ["host-cli"])).toEqual(new Map());
  expect(none.repository.find).not.toHaveBeenCalled();
});
