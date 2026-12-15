import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { mcpSecurityLedger } from "../mcp-security-ledger.js";

export class McpSecurityLedger1765756806540 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: "operations_mcp_security_ledger",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          {
            name: "sequence",
            type: "bigint",
            isGenerated: true,
            generationStrategy: "increment",
          },
          { name: "account_id", type: "uuid" },
          { name: "token_id", type: "uuid" },
          { name: "state", type: "varchar" },
          { name: "occurred_at", type: "timestamptz" },
          { name: "protected_at", type: "timestamptz", isNullable: true },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(mcpSecurityLedger).count())
      throw new Error("Refusing to discard MCP security records.");
    await runner.dropTable("operations_mcp_security_ledger");
  }
}
