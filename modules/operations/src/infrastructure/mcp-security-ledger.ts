import { randomUUID } from "node:crypto";
import { EntitySchema, IsNull, type EntityManager } from "typeorm";
import { appendRecoveryFile } from "./site-deletion-ledger.js";

export interface McpSecurityChange {
  accountId: string;
  tokenId: string;
  state: "active" | "inactive" | "revoked";
  occurredAt: Date;
}

interface McpSecurityEntry extends McpSecurityChange {
  id: string;
  sequence: string;
  protectedAt: Date | null;
}

export const mcpSecurityLedger = new EntitySchema<McpSecurityEntry>({
  name: "McpSecurityLedger",
  tableName: "operations_mcp_security_ledger",
  columns: {
    id: { type: "uuid", primary: true },
    sequence: { type: "bigint", generated: "increment" },
    accountId: { name: "account_id", type: "uuid" },
    tokenId: { name: "token_id", type: "uuid" },
    state: { type: "varchar" },
    occurredAt: { name: "occurred_at", type: "timestamptz" },
    protectedAt: { name: "protected_at", type: "timestamptz", nullable: true },
  },
});

export async function recordMcpSecurityChange(
  manager: EntityManager,
  change: McpSecurityChange,
) {
  await manager
    .getRepository(mcpSecurityLedger)
    .insert({ ...change, id: randomUUID() });
}

export async function mcpSecurityProtectionPending(
  manager: EntityManager,
  accountId: string,
) {
  const pending = await manager.getRepository(mcpSecurityLedger).find({
    select: { tokenId: true },
    where: { accountId, protectedAt: IsNull() },
  });
  return new Set(pending.map(({ tokenId }) => tokenId));
}

export async function protectPendingMcpChanges(
  manager: EntityManager,
  directory: string,
  verifyMount: (directory: string) => Promise<void>,
  write: typeof appendRecoveryFile = appendRecoveryFile,
) {
  const ledger = manager.getRepository(mcpSecurityLedger);
  const pending = await ledger.find({
    where: { protectedAt: IsNull() },
    order: { sequence: "ASC" },
    take: 20,
  });
  if (!pending.length) return;
  await verifyMount(directory);
  for (const { id, sequence, tokenId, state, occurredAt } of pending) {
    if (!/^\d+$/.test(sequence))
      throw new Error("Invalid MCP security record sequence.");
    if (!/^[0-9a-f-]{36}$/i.test(id))
      throw new Error("Invalid MCP security record ID.");
    await write(directory, `mcp-security-${id}.json`, {
      kind: "mcp-token",
      sequence,
      tokenId,
      state,
      at: occurredAt,
    });
    await ledger.update(
      { id, protectedAt: IsNull() },
      { protectedAt: new Date() },
    );
  }
}
