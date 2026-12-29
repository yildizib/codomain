import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { mcpAdmissionPolicies } from "../mcp-admission-policy.js";

const table = "usage_mcp_admission_policy";
export class McpAdmissionPolicy1765756807050 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "scope", type: "varchar", length: "36", isPrimary: true },
          { name: "resource", type: "varchar", length: "32", isPrimary: true },
          { name: "value", type: "integer" },
        ],
      }),
    );
  }
  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(mcpAdmissionPolicies).exists())
      throw new Error("Refusing to discard configured MCP rate limits.");
    await runner.dropTable(table);
  }
}
