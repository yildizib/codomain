import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
  mcpSecurityProtectionPending,
  protectPendingMcpChanges,
  recordMcpSecurityChange,
} from "../modules/operations/src/infrastructure/mcp-security-ledger";
import { McpSecurityLedger1765756806540 } from "../modules/operations/src/infrastructure/migrations/1765756806540-mcp-security-ledger";

it("keeps security events pending until their independently stored records are durable", async () => {
  const accountId = crypto.randomUUID();
  const tokenId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const entry = {
    id,
    accountId,
    tokenId,
    sequence: "1",
    state: "revoked",
    occurredAt: new Date(),
  } as const;
  const repository = {
    insert: vi.fn(),
    update: vi.fn(),
    find: vi.fn().mockResolvedValue([entry]),
    count: vi.fn(),
  };
  const manager = { getRepository: () => repository } as unknown as Parameters<
    typeof protectPendingMcpChanges
  >[0];
  await recordMcpSecurityChange(manager, {
    accountId,
    tokenId,
    state: "revoked",
    occurredAt: entry.occurredAt,
  });
  expect(repository.insert).toHaveBeenCalledWith(
    expect.objectContaining({ accountId, tokenId, state: "revoked" }),
  );
  expect(await mcpSecurityProtectionPending(manager, accountId)).toEqual(
    new Set([tokenId]),
  );
  const directory = await mkdtemp(join(tmpdir(), "codomain-mcp-ledger-"));
  const verifyMount = vi.fn().mockResolvedValue(undefined);
  try {
    repository.find.mockResolvedValueOnce([]);
    await protectPendingMcpChanges(manager, directory, verifyMount);
    expect(verifyMount).not.toHaveBeenCalled();
    verifyMount.mockRejectedValueOnce(new Error("Mount unavailable"));
    await expect(
      protectPendingMcpChanges(manager, directory, verifyMount),
    ).rejects.toThrow("Mount unavailable");
    expect(repository.update).not.toHaveBeenCalled();
    await protectPendingMcpChanges(manager, directory, verifyMount);
    const path = join(directory, `mcp-security-${id}.json`);
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual({
      kind: "mcp-token",
      sequence: "1",
      tokenId,
      state: "revoked",
      at: entry.occurredAt.toISOString(),
    });
    expect(repository.update).toHaveBeenCalledWith(
      expect.objectContaining({ id }),
      { protectedAt: expect.any(Date) },
    );
    repository.find.mockResolvedValueOnce([{ ...entry, sequence: "invalid" }]);
    await expect(
      protectPendingMcpChanges(manager, directory, verifyMount),
    ).rejects.toThrow("Invalid MCP security record sequence");
  } finally {
    await rm(directory, { recursive: true });
  }
  const migration = new McpSecurityLedger1765756806540();
  const runner = {
    manager,
    createTable: vi.fn(),
    dropTable: vi.fn(),
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  repository.count.mockResolvedValueOnce(1);
  await expect(migration.down(runner)).rejects.toThrow(
    "Refusing to discard MCP security records",
  );
  await migration.down(runner);
  expect(runner.dropTable).toHaveBeenCalledWith(
    "operations_mcp_security_ledger",
  );
});
