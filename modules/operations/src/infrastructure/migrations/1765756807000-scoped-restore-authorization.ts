import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

const table = "operations_scoped_restore_authorization";

export class ScopedRestoreAuthorization1765756807000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "admin_id", type: "uuid", isUnique: true },
          { name: "admin_version", type: "integer" },
          { name: "session_digest", type: "varchar", length: "64" },
          { name: "command_digest", type: "varchar", length: "64" },
          { name: "expires_at", type: "timestamptz" },
        ],
        foreignKeys: [
          {
            columnNames: ["admin_id"],
            referencedTableName: "identity_admin_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    await runner.dropTable(table);
  }
}
