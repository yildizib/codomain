import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { ownerExports } from "../owner-export.js";

const tableName = "operations_owner_export";

export class OwnerExport1765756806830 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: tableName,
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "requested_at", type: "timestamptz" },
          { name: "prepared_at", type: "timestamptz", isNullable: true },
          { name: "expires_at", type: "timestamptz", isNullable: true },
          { name: "archive_id", type: "uuid", isNullable: true },
          {
            name: "ready_mail_id",
            type: "uuid",
            isUnique: true,
            isNullable: true,
          },
          { name: "status", type: "varchar" },
        ],
        indices: [
          {
            name: "ix_operations_owner_export_account",
            columnNames: ["account_id", "requested_at"],
          },
          {
            name: "ix_operations_owner_export_status",
            columnNames: ["status", "requested_at"],
          },
        ],
        foreignKeys: [
          {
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
    if (await runner.manager.getRepository(ownerExports).exists())
      throw new Error("Refusing to discard existing customer export requests.");
    await runner.dropTable(tableName);
  }
}
