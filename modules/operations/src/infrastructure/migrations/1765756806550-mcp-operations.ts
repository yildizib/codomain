import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { mcpOperations } from "../mcp-operation.js";

export class McpOperations1765756806550 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: "operations_mcp_operation",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "token_id", type: "uuid" },
          { name: "request_key", type: "uuid" },
          { name: "fingerprint", type: "varchar", length: "64" },
          { name: "tool", type: "varchar", length: "40" },
          { name: "status", type: "varchar" },
          { name: "progress", type: "integer", default: 0 },
          { name: "cancellable", type: "boolean", default: false },
          { name: "result", type: "text", isNullable: true },
          { name: "expires_at", type: "timestamptz", isNullable: true },
          { name: "updated_at", type: "timestamptz" },
        ],
        uniques: [
          {
            name: "uq_mcp_operation_actor_key",
            columnNames: ["account_id", "token_id", "request_key"],
          },
        ],
        indices: [
          { name: "ix_mcp_operation_expiry", columnNames: ["expires_at"] },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(mcpOperations).count())
      throw new Error("Refusing to discard MCP operation history.");
    await runner.dropTable("operations_mcp_operation");
  }
}
