import { expect, it, vi } from "vitest";
import { PostgresMcpCredentials } from "../modules/identity/src/infrastructure/mcp-credential";
import { McpCredentials1765756806530 } from "../modules/identity/src/infrastructure/migrations/1765756806530-mcp-credentials";

it("never returns persisted hashes and enforces eligibility, lifecycle and effective limits", async () => {
  const accountId = crypto.randomUUID();
  const account = {
    id: accountId,
    verifiedAt: new Date(),
    deletionDueAt: null,
  };
  const owners = { findOne: vi.fn().mockResolvedValue(account) };
  const settings = { findOneBy: vi.fn().mockResolvedValue(null) };
  const repository = {
    countBy: vi.fn().mockResolvedValue(0),
    insert: vi.fn(),
    find: vi.fn(),
    findOneBy: vi.fn(),
    update: vi.fn(),
  };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      ({
        PasswordAccount: owners,
        McpCredentialLimit: settings,
        McpCredential: repository,
      })[options.name],
    transaction: (run: (value: unknown) => unknown) => run(manager),
  };
  const store = new PostgresMcpCredentials(
    manager as unknown as ConstructorParameters<
      typeof PostgresMcpCredentials
    >[0],
  );
  const recordSecurity = vi.fn();
  const change = (input: Parameters<typeof store.change>[1]) =>
    store.change(accountId, input, recordSecurity);
  owners.findOne.mockResolvedValueOnce(null);
  expect(await store.issue(accountId, "atlas", 90)).toEqual({
    status: "not-found",
  });
  repository.countBy.mockResolvedValueOnce(5);
  expect(await store.issue(accountId, "atlas", 90)).toEqual({
    status: "limit",
    limit: 5,
  });
  settings.findOneBy.mockResolvedValueOnce({ limit: 1 });
  const issued = await store.issue(accountId, "atlas", 90);
  expect(issued.status).toBe("issued");
  if (issued.status !== "issued") throw new Error("Expected token");
  expect(issued.secret).toMatch(/^cdm_/);
  const row = repository.insert.mock.calls[0]![0];
  expect(row.digest).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(row)).not.toContain(issued.secret);
  repository.find.mockResolvedValue([row]);
  expect(await store.list(accountId)).toEqual([issued.credential]);
  expect(await store.authenticate("invalid")).toBeUndefined();
  repository.findOneBy.mockResolvedValueOnce(null);
  expect(await store.authenticate(issued.secret)).toBeUndefined();
  repository.findOneBy.mockImplementation(async () => ({ ...row }));
  expect(await store.authenticate(issued.secret)).toEqual({
    accountId,
    tokenId: row.id,
  });
  owners.findOne.mockResolvedValueOnce({ ...account, verifiedAt: null });
  expect(await store.authenticate(issued.secret)).toBeUndefined();
  owners.findOne.mockResolvedValueOnce(null);
  expect(await change({ action: "revoke", id: row.id })).toEqual({
    status: "not-found",
  });
  repository.findOneBy.mockResolvedValueOnce(null);
  expect(await change({ action: "revoke", id: row.id })).toEqual({
    status: "not-found",
  });
  expect(await change({ action: "deactivate", id: row.id })).toMatchObject({
    credential: { state: "inactive" },
  });
  repository.findOneBy.mockResolvedValueOnce({
    ...row,
    state: "inactive",
    expiresAt: new Date(0),
  });
  expect(await change({ action: "reactivate", id: row.id })).toEqual({
    status: "expired",
  });
  repository.findOneBy.mockResolvedValueOnce({ ...row, state: "inactive" });
  repository.countBy.mockResolvedValueOnce(5);
  expect(await change({ action: "reactivate", id: row.id })).toEqual({
    status: "limit",
    limit: 5,
  });
  repository.findOneBy.mockResolvedValueOnce({ ...row, state: "inactive" });
  expect(await change({ action: "reactivate", id: row.id })).toMatchObject({
    credential: { state: "active" },
  });
  expect(
    await change({
      action: "rename",
      id: row.id,
      name: "new",
    }),
  ).toMatchObject({ credential: { name: "new" } });
  expect(await change({ action: "revoke", id: row.id })).toMatchObject({
    credential: { state: "revoked" },
  });
  repository.findOneBy.mockResolvedValueOnce({ ...row, state: "revoked" });
  expect(await change({ action: "reactivate", id: row.id })).toEqual({
    status: "not-found",
  });
  repository.findOneBy.mockResolvedValueOnce({
    ...row,
    expiresAt: new Date(0),
  });
  expect(await store.authenticate(issued.secret)).toBeUndefined();
  expect(recordSecurity.mock.calls.map(([, entry]) => entry.state)).toEqual([
    "inactive",
    "active",
    "revoked",
  ]);
  expect(await store.issue(accountId, "no expiry", null)).toMatchObject({
    credential: { expiresAt: null },
  });
});

it("migrates credential storage and refuses rollback while it holds credentials or policy", async () => {
  const count = vi.fn().mockResolvedValue(0);
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const runner = {
    createTable,
    dropTable,
    manager: { getRepository: () => ({ count }) },
  } as unknown as Parameters<McpCredentials1765756806530["up"]>[0];
  const migration = new McpCredentials1765756806530();
  await migration.up(runner);
  expect(createTable.mock.calls.map(([table]) => table.name)).toEqual([
    "identity_mcp_credential",
    "identity_mcp_credential_limit",
  ]);
  count.mockResolvedValueOnce(1);
  await expect(migration.down(runner)).rejects.toThrow("Refusing");
  await migration.down(runner);
  expect(dropTable).toHaveBeenCalledTimes(2);
});
