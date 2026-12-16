import type { EntityManager } from "typeorm";
import { expect, it, vi } from "vitest";
import { reconcileRestoredIdentity } from "../src/infrastructure/restore-identity-security";

const accountId = "70b86131-6ff2-48e0-99d9-3ebc358143ef";
const codeId = "8115f21d-71ca-8115-8cdd-ac1bdf223417";

function fakeManager() {
  const codes = {
    findBy: vi
      .fn()
      .mockResolvedValue([
        { digest: "a".repeat(64) },
        { digest: "b".repeat(64) },
      ]),
    delete: vi.fn(),
  };
  const accounts = { update: vi.fn() };
  const tokens = { update: vi.fn() };
  const getRepository = vi
    .fn()
    .mockReturnValueOnce(codes)
    .mockReturnValueOnce(accounts)
    .mockReturnValueOnce(tokens);
  const deleteAll = vi.fn();
  return {
    codes,
    accounts,
    tokens,
    getRepository,
    deleteAll,
    manager: { getRepository, deleteAll } as unknown as EntityManager,
  };
}

it("applies protected identity records and clears pre-restore challenges", async () => {
  const { manager, codes, accounts, deleteAll } = fakeManager();
  const revocation = (
    sessionVersion: number,
    passwordRenewalRequired: boolean,
  ) => ({
    name: "customer-session-revocation.json",
    data: {
      kind: "customer-session-revocation",
      accountId,
      siteId: null,
      sessionVersion,
      passwordRenewalRequired,
    },
  });
  await reconcileRestoredIdentity(manager, [
    revocation(3, false),
    {
      name: `administrator-recovery-code-use-${codeId}.json`,
      data: {
        kind: "administrator-recovery-code-use",
        administratorId: accountId,
        codeId,
      },
    },
    revocation(2, true),
  ]);
  expect(codes.delete).toHaveBeenCalledExactlyOnceWith({
    adminId: accountId,
    digest: "a".repeat(64),
  });
  expect(accounts.update).toHaveBeenNthCalledWith(
    1,
    {
      id: accountId,
      sessionVersion: expect.objectContaining({ type: "lessThan", value: 2 }),
    },
    { sessionVersion: 2, passwordRenewalRequired: true },
  );
  expect(accounts.update).toHaveBeenNthCalledWith(
    2,
    {
      id: accountId,
      sessionVersion: expect.objectContaining({ type: "lessThan", value: 3 }),
    },
    { sessionVersion: 3 },
  );
  expect(deleteAll.mock.calls.map(([entity]) => entity.options.name)).toEqual([
    "LoginCodeDelivery",
    "LoginChallenge",
    "AccountLinkDelivery",
    "AccountLink",
    "AdminLoginChallenge",
    "AdminActionChallenge",
  ]);
});

it("keeps token revocations permanent and honors the latest deactivation without activating credentials", async () => {
  const { manager, tokens } = fakeManager();
  const reactivated = "97086131-6ff2-48e0-99d9-3ebc358143ef";
  const inactive = "87086131-6ff2-48e0-99d9-3ebc358143ef";
  const change = (
    tokenId: string,
    sequence: string,
    state: string,
    at = "2026-01-01T00:00:00.000Z",
  ) => ({
    name: "mcp-security.json",
    data: { kind: "mcp-token", tokenId, sequence, state, at },
  });
  await reconcileRestoredIdentity(manager, [
    change(reactivated, "12", "active"),
    change(accountId, "13", "active"),
    change(inactive, "11", "inactive"),
    change(inactive, "14", "active"),
    change(inactive, "1", "inactive", "2026-01-02T00:00:00.000Z"),
    change(reactivated, "1", "inactive"),
    change(accountId, "2", "revoked"),
  ]);
  expect(tokens.update.mock.calls).toEqual([
    [{ id: accountId }, { state: "revoked" }],
    [{ id: inactive, state: "active" }, { state: "inactive" }],
  ]);
});

it.each([
  {
    kind: "administrator-recovery-code-use",
    administratorId: accountId,
    codeId,
  },
  {
    kind: "customer-session-revocation",
    accountId,
    siteId: null,
    sessionVersion: 1.5,
    passwordRenewalRequired: false,
  },
])(
  "rejects inconsistent protected identity evidence before changing data",
  async (data) => {
    const { manager, getRepository, deleteAll } = fakeManager();
    await expect(
      reconcileRestoredIdentity(manager, [{ name: "invalid.json", data }]),
    ).rejects.toThrow("Invalid protected");
    expect(getRepository).not.toHaveBeenCalled();
    expect(deleteAll).not.toHaveBeenCalled();
  },
);
