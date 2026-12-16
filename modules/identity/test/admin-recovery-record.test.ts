import { expect, it, vi } from "vitest";
import {
  administratorRecoveryCodeId,
  PostgresAdminAccess,
} from "../src/infrastructure/postgres-admin-access";

it("records only consumed recovery codes with a stable opaque ID in the same transaction", async () => {
  const digest = "a".repeat(64);
  const remove = vi
    .fn()
    .mockResolvedValueOnce({ affected: 1 })
    .mockResolvedValueOnce({ affected: 0 });
  const manager = {
    getRepository(schema: { options: { name: string } }) {
      return schema.options.name === "AdminAccount"
        ? { findOne: async () => ({ id: "administrator" }) }
        : { delete: remove };
    },
  };
  const database = {
    transaction: async (
      operation: (value: typeof manager) => Promise<boolean>,
    ) => operation(manager),
  } as unknown as ConstructorParameters<typeof PostgresAdminAccess>[0];
  const record = vi.fn();
  const audit = vi.fn();
  const store = new PostgresAdminAccess(database, audit, record);
  await expect(store.useRecoveryCode("administrator", 0, digest)).resolves.toBe(
    true,
  );
  await expect(store.useRecoveryCode("administrator", 0, digest)).resolves.toBe(
    false,
  );
  const codeId = administratorRecoveryCodeId(digest);
  expect(codeId).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  expect(codeId).not.toBe(administratorRecoveryCodeId("b".repeat(64)));
  expect(record).toHaveBeenCalledExactlyOnceWith(
    manager,
    "administrator",
    codeId,
    expect.any(Date),
  );
});
