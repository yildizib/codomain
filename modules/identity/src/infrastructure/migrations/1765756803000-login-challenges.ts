import {
  Table,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";

export class LoginChallenges1765756803000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.addColumn(
      "identity_account",
      new TableColumn({
        name: "login_otp_enabled",
        type: "boolean",
        default: false,
      }),
    );
    await runner.createTable(
      new Table({
        name: "identity_login_challenge",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "state", type: "jsonb" },
          { name: "expires_at", type: "timestamptz" },
        ],
        indices: [
          {
            name: "ix_identity_login_challenge_expiry",
            columnNames: ["expires_at"],
          },
        ],
        foreignKeys: [
          {
            name: "fk_identity_login_challenge_account",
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
        name: "identity_login_code_delivery",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "challenge_id", type: "uuid" },
          { name: "code_digest", type: "varchar", length: "64" },
          { name: "sealed_code", type: "varchar" },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (
      await runner.manager
        .getRepository("PasswordAccount")
        .countBy({ loginOtpEnabled: true })
    ) {
      throw new Error("Refusing to disable active login OTP settings.");
    }
    await runner.dropTable("identity_login_code_delivery");
    await runner.dropTable("identity_login_challenge");
    await runner.dropColumn("identity_account", "login_otp_enabled");
  }
}
