import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { mailDeliveryPolicy } from "../mail-delivery-policy.js";
import { quotaMailAttempt } from "../quota-mail-attempt.js";

export class MailDelivery1765756807070 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: "communications_mail_delivery_policy",
        columns: [
          { name: "id", type: "integer", isPrimary: true },
          { name: "settings", type: "jsonb" },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "communications_quota_mail_attempt",
        columns: [
          { name: "attempt_id", type: "uuid", isPrimary: true },
          { name: "mail_id", type: "uuid" },
          { name: "recipient", type: "varchar", length: "254" },
          { name: "language", type: "varchar", length: "2" },
          { name: "type", type: "varchar" },
          { name: "status", type: "varchar" },
          { name: "retry_count", type: "smallint" },
          { name: "started_at", type: "timestamptz" },
          { name: "finished_at", type: "timestamptz", isNullable: true },
          { name: "next_attempt_at", type: "timestamptz", isNullable: true },
          { name: "error", type: "varchar", isNullable: true },
          { name: "response_code", type: "integer", isNullable: true },
          { name: "message_id", type: "varchar" },
        ],
        foreignKeys: [
          {
            name: "fk_quota_mail_attempt_mail",
            columnNames: ["mail_id"],
            referencedTableName: "communications_quota_mail",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
        indices: [
          {
            name: "ix_quota_mail_attempt_started",
            columnNames: ["started_at"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      (await runner.manager.getRepository(quotaMailAttempt).exists()) ||
      (await runner.manager.getRepository(mailDeliveryPolicy).exists())
    )
      throw new Error("Refusing to discard mail delivery records or settings.");
    await runner.dropTable("communications_quota_mail_attempt");
    await runner.dropTable("communications_mail_delivery_policy");
  }
}
