import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

export class SignInActivity1765756804000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "identity_sign_in_activity",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid", isNullable: true },
          { name: "method", type: "varchar" },
          { name: "outcome", type: "varchar" },
          { name: "recorded_at", type: "timestamptz" },
          { name: "ip", type: "varchar", length: "45" },
          { name: "device", type: "varchar", length: "32" },
          { name: "browser", type: "varchar", length: "256" },
          { name: "device_key", type: "varchar", length: "64" },
        ],
        indices: [
          {
            name: "ix_identity_sign_in_account_time",
            columnNames: ["account_id", "recorded_at"],
          },
          { name: "ix_identity_sign_in_expiry", columnNames: ["recorded_at"] },
        ],
        foreignKeys: [
          {
            name: "fk_identity_sign_in_account",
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
        name: "identity_sign_in_alert",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "activity_id", type: "uuid" },
          { name: "kind", type: "varchar" },
          { name: "recorded_at", type: "timestamptz" },
        ],
        indices: [
          {
            name: "ix_identity_alert_owner_time",
            columnNames: ["account_id", "recorded_at"],
          },
        ],
        foreignKeys: [
          {
            name: "fk_identity_alert_activity",
            columnNames: ["activity_id"],
            referencedTableName: "identity_sign_in_activity",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository("SignInActivity").count()) {
      throw new Error("Refusing to erase sign-in history.");
    }
    await runner.dropTable("identity_sign_in_alert");
    await runner.dropTable("identity_sign_in_activity");
  }
}
