import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { adminSupportGrants } from "../admin-support-schema.js";

const table = "identity_admin_support_grant";

export class AdminSupport1765756806880 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "admin_id", type: "uuid", isPrimary: true },
          { name: "admin_version", type: "integer" },
          { name: "session_digest", type: "varchar", length: "64" },
          { name: "account_id", type: "uuid" },
          { name: "reason", type: "varchar", length: "500" },
          { name: "challenge_id", type: "uuid" },
          {
            name: "code_digest",
            type: "varchar",
            length: "64",
            isNullable: true,
          },
          { name: "otp", type: "jsonb", isNullable: true },
          { name: "expires_at", type: "timestamptz" },
          { name: "started_at", type: "timestamptz", isNullable: true },
        ],
        indices: [
          {
            name: "ix_identity_admin_support_expiry",
            columnNames: ["expires_at"],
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
    if (await runner.manager.getRepository(adminSupportGrants).exists())
      throw new Error(
        "Refusing to discard existing administrator support grants.",
      );
    await runner.dropTable(table);
  }
}
