import {
  IsNull,
  Table,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";

export class GoogleCredentials1765756802000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await this.allowPasswordless(runner, true);
    await runner.createTable(
      new Table({
        name: "identity_google_credential",
        columns: [
          { name: "account_id", type: "uuid", isPrimary: true },
          { name: "subject", type: "varchar", length: "255" },
        ],
        foreignKeys: [
          {
            name: "fk_identity_google_account",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
        uniques: [
          { name: "uq_identity_google_subject", columnNames: ["subject"] },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (
      (await runner.manager.getRepository("GoogleCredential").count()) ||
      (await runner.manager
        .getRepository("PasswordAccount")
        .countBy({ passwordHash: IsNull() }))
    ) {
      throw new Error(
        "Refusing to drop linked Google credentials or passwordless accounts.",
      );
    }
    await runner.dropTable("identity_google_credential");
    await this.allowPasswordless(runner, false);
  }

  private async allowPasswordless(runner: QueryRunner, nullable: boolean) {
    const table = await runner.getTable("identity_account");
    const password = table?.findColumnByName("password_hash");
    if (!table || !password)
      throw new Error("Missing password account column.");
    const next = password.clone();
    next.isNullable = nullable;
    await runner.changeColumn(table, password, next);
  }
}
