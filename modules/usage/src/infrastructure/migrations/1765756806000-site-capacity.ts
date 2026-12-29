import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { siteLimit } from "../site-capacity.js";

export class SiteCapacity1765756806000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "usage_site_limit",
        columns: [
          { name: "id", type: "integer", isPrimary: true },
          { name: "default_limit", type: "integer" },
        ],
      }),
    );
    await runner.manager
      .getRepository(siteLimit)
      .insert({ id: 1, defaultLimit: 5 });
    await runner.createTable(
      new Table({
        name: "usage_site_capacity",
        columns: [
          { name: "account_id", type: "uuid", isPrimary: true },
          { name: "allocated", type: "integer", default: 0 },
          { name: "limit_override", type: "integer", isNullable: true },
        ],
        foreignKeys: [
          {
            name: "fk_usage_site_capacity_account",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable("usage_site_capacity");
    await runner.dropTable("usage_site_limit");
  }
}
