import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { quotaNotificationMail } from "../quota-notification-mail.js";

const name = "communications_quota_mail";
export class QuotaMail1765756806750 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name,
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "quota", type: "jsonb" },
          { name: "state", type: "varchar" },
          { name: "attempt", type: "smallint" },
          {
            name: "operation_id",
            type: "uuid",
            isNullable: true,
            isUnique: true,
          },
          { name: "created_at", type: "timestamptz" },
          { name: "next_attempt_at", type: "timestamptz" },
          { name: "updated_at", type: "timestamptz" },
        ],
        foreignKeys: [
          {
            name: "fk_quota_mail_account",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
        indices: [
          {
            name: "ix_quota_mail_pending",
            columnNames: ["state", "next_attempt_at"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(quotaNotificationMail).exists()) {
      throw new Error("Refusing to discard quota email delivery history.");
    }
    await runner.dropTable(name);
  }
}
