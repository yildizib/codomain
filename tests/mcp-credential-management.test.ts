import { expect, it, vi } from "vitest";
import { createMcpCredentialManagement } from "../apps/api/src/mcp-credentials";

const stubs = vi.hoisted(() => ({
  issue: vi.fn(),
  change: vi.fn(),
  list: vi.fn(),
  run: vi.fn(),
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  PostgresMcpCredentials: class {
    issue = stubs.issue;
    change = stubs.change;
    list = stubs.list;
  },
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  runSiteMutation: stubs.run,
  mcpSecurityProtectionPending: async () => new Set<string>(),
  recordMcpSecurityChange: vi.fn(),
}));

it("returns the secret only after a fresh issuance commits and never puts it into the receipt", async () => {
  const owner = crypto.randomUUID();
  const key = crypto.randomUUID();
  const credential = {
    id: crypto.randomUUID(),
    state: "active",
    name: "Assistant",
    createdAt: new Date().toISOString(),
    expiresAt: null,
  };
  const command = {
    action: "issue",
    name: credential.name,
    days: null,
  } as const;
  const stored = { status: "issued", credential };
  const secret = `cdm_${"b".repeat(43)}`;
  const management = createMcpCredentialManagement({
    manager: {},
  } as Parameters<typeof createMcpCredentialManagement>[0]);
  stubs.issue.mockResolvedValue({ ...stored, secret });
  stubs.run.mockImplementationOnce(
    async (_db, _account, _key, _fingerprint, run) => {
      const result = await run({});
      expect(result).toEqual(stored);
      return { status: "result", result };
    },
  );
  expect(await management.change(owner, key, command)).toEqual({
    status: "result",
    result: { ...stored, secret },
  });
  stubs.run.mockImplementationOnce(
    async (_db, _account, _key, _fingerprint, _run, read) => ({
      status: "result",
      result: read({ ...stored, secret }),
    }),
  );
  expect(await management.change(owner, key, command)).toEqual({
    status: "result",
    result: stored,
  });
  expect(stubs.issue).toHaveBeenCalledExactlyOnceWith(
    owner,
    credential.name,
    null,
  );
  stubs.list.mockResolvedValue([credential]);
  expect(await management.list(owner)).toEqual([
    { ...credential, protectionPending: false },
  ]);
  stubs.change.mockResolvedValue({ status: "changed", credential });
  stubs.run.mockImplementationOnce(
    async (_db, _account, _key, _fingerprint, run) => ({
      status: "result",
      result: await run({}),
    }),
  );
  expect(
    await management.change(owner, crypto.randomUUID(), {
      action: "revoke",
      id: credential.id,
    }),
  ).toMatchObject({ result: { status: "changed" } });
});
