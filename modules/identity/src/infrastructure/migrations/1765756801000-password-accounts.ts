import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

export class PasswordAccounts1765756801000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "identity_account",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "email", type: "varchar", length: "254" },
          { name: "password_hash", type: "varchar" },
          { name: "language", type: "varchar", length: "2" },
          { name: "terms_version", type: "varchar" },
          { name: "privacy_version", type: "varchar" },
          { name: "accepted_at", type: "timestamptz" },
          { name: "verified_at", type: "timestamptz", isNullable: true },
          { name: "session_version", type: "integer" },
        ],
        uniques: [
          { name: "uq_identity_account_email", columnNames: ["email"] },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "identity_link",
        columns: [
          { name: "account_id", type: "uuid", isPrimary: true },
          { name: "purpose", type: "varchar", isPrimary: true },
          { name: "digest", type: "varchar", length: "64" },
          { name: "expires_at", type: "timestamptz" },
          { name: "consumed_at", type: "timestamptz", isNullable: true },
        ],
        uniques: [{ name: "uq_identity_link_digest", columnNames: ["digest"] }],
        foreignKeys: [
          {
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
          },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "identity_link_delivery",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "purpose", type: "varchar" },
          { name: "digest", type: "varchar", length: "64" },
          { name: "sealed_token", type: "varchar" },
          { name: "created_at", type: "timestamptz" },
        ],
        foreignKeys: [
          {
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository("PasswordAccount").count()) {
      throw new Error(
        "Refusing to drop identity tables with recorded accounts.",
      );
    }
    await runner.dropTable("identity_link_delivery");
    await runner.dropTable("identity_link");
    await runner.dropTable("identity_account");
  }
}
