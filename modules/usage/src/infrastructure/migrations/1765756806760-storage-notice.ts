import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { storageNotices } from "../storage-notice.js";

const name = "usage_storage_notice";
export class StorageNotice1765756806760 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name,
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "site_id", type: "uuid", isNullable: true },
          { name: "threshold", type: "smallint" },
          { name: "used_bytes", type: "varchar", length: "20" },
          { name: "limit_bytes", type: "varchar", length: "20" },
          { name: "occurred_at", type: "timestamptz" },
        ],
        foreignKeys: [
          {
            name: "fk_storage_notice_account",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
        indices: [
          {
            name: "ix_storage_notice_owner_time",
            columnNames: ["account_id", "occurred_at"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(storageNotices).exists()) {
      throw new Error("Refusing to discard storage threshold crossings.");
    }
    await runner.dropTable(name);
  }
}
