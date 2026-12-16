import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

const table = "identity_admin_action_challenge";

export class AdminActionChallenge1765756806940 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "admin_id", type: "uuid", isPrimary: true },
          { name: "version", type: "integer" },
          { name: "session_digest", type: "varchar", length: "64" },
          { name: "command_digest", type: "varchar", length: "64" },
          { name: "challenge_id", type: "uuid" },
          {
            name: "code_digest",
            type: "varchar",
            length: "64",
            isNullable: true,
          },
          { name: "otp", type: "jsonb" },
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
