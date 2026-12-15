import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { mcpCredentialLimits, mcpCredentials } from "../mcp-credential.js";

export class McpCredentials1765756806530 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: "identity_mcp_credential",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "name", type: "varchar", length: "100" },
          { name: "digest", type: "varchar", length: "64", isUnique: true },
          { name: "state", type: "varchar" },
          { name: "created_at", type: "timestamptz" },
          { name: "expires_at", type: "timestamptz", isNullable: true },
        ],
        indices: [
          {
            name: "ix_identity_mcp_owner_state",
            columnNames: ["account_id", "state"],
          },
        ],
        foreignKeys: [
          {
            name: "fk_identity_mcp_owner",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "identity_mcp_credential_limit",
        columns: [
          { name: "scope", type: "varchar", length: "36", isPrimary: true },
          { name: "limit", type: "integer" },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      (await runner.manager.getRepository(mcpCredentials).count()) ||
      (await runner.manager.getRepository(mcpCredentialLimits).count())
    ) {
      throw new Error("Refusing to discard MCP credentials or limit settings.");
    }
    await runner.dropTable("identity_mcp_credential_limit");
    await runner.dropTable("identity_mcp_credential");
  }
}
