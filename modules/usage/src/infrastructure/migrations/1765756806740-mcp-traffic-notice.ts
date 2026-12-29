import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { mcpTrafficNotices } from "../mcp-traffic-notice.js";

const name = "usage_mcp_traffic_notice";
export class McpTrafficNotice1765756806740 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name,
        columns: [
          { name: "token_id", type: "uuid", isPrimary: true },
          { name: "day", type: "date", isPrimary: true },
          { name: "resource", type: "varchar", isPrimary: true },
          { name: "threshold", type: "smallint", isPrimary: true },
        ],
        foreignKeys: [
          {
            name: "fk_mcp_traffic_notice_credential",
            columnNames: ["token_id"],
            referencedTableName: "identity_mcp_credential",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
        indices: [{ name: "ix_mcp_traffic_notice_day", columnNames: ["day"] }],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(mcpTrafficNotices).exists()) {
      throw new Error("Refusing to discard recorded MCP quota notice claims.");
    }
    await runner.dropTable(name);
  }
}
