import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { retiredSites } from "../retired-site.js";

const table = "publishing_retired_site";
export class RetiredSite1765756807100 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "site_id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "last_version_number", type: "integer" },
        ],
        indices: [
          {
            name: "ix_publishing_retired_site_account",
            columnNames: ["account_id"],
          },
        ],
        foreignKeys: [
          {
            name: "fk_publishing_retired_site_account",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
  }
  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(retiredSites).exists())
      throw new Error("Refusing to discard retained version numbers.");
    await runner.dropTable(table);
  }
}
