import type { EntityManager, FindOperator } from "typeorm";
import { expect, it, vi } from "vitest";
import { listAdminAudit } from "../src/infrastructure/admin-audit";

const at = (day: number) => new Date(Date.UTC(2026, 11, day));
const row = (id: string, day: number) => ({
  id,
  occurredAt: at(day),
  actor: "a",
  action: "limit.storage",
  outcome: "succeeded",
  details: null,
});
function fake(rows: object[]) {
  const find = vi.fn().mockResolvedValue(rows);
  return {
    find,
    manager: { getRepository: () => ({ find }) } as unknown as EntityManager,
  };
}

it("orders newest first, bounds the page and returns a cursor only when more rows exist", async () => {
  const { manager, find } = fake([row("c", 3), row("b", 2), row("a", 1)]);
  const page = await listAdminAudit(manager, { limit: 2 });
  expect(page.entries.map(({ id }) => id)).toEqual(["c", "b"]);
  expect(page.next).toEqual({ occurredAt: at(2), id: "b" });
  expect(find.mock.calls[0]?.[0]).toMatchObject({
    take: 3,
    order: { occurredAt: "DESC", id: "DESC" },
  });
  const last = await listAdminAudit(fake([row("a", 1)]).manager, { limit: 2 });
  expect(last.next).toBeNull();
});

it("matches an action exactly or as a family with wildcards escaped, and keys the cursor on time and id", async () => {
  const { manager, find } = fake([]);
  await listAdminAudit(manager, {
    limit: 5,
    action: "limit_%",
    cursor: { occurredAt: at(2), id: "b" },
  });
  const where = find.mock.calls[0]?.[0].where as Record<string, unknown>[];
  expect(where).toHaveLength(4);
  const patterns = where
    .map((clause) => clause["action"])
    .filter((value): value is FindOperator<string> => typeof value !== "string")
    .map((operator) => operator.value);
  expect(patterns).toEqual([String.raw`limit\_\%.%`, String.raw`limit\_\%.%`]);
  expect(where.filter((clause) => clause["action"] === "limit_%")).toHaveLength(
    2,
  );
});
