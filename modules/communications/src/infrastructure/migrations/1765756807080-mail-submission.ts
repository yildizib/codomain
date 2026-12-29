import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { mailSubmission } from "../mail-submission.js";

const name = "communications_mail_submission";
export class MailSubmission1765756807080 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name,
        columns: [
          { name: "attempt_id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid", isNullable: true },
          { name: "recipient", type: "varchar", length: "254" },
          { name: "language", type: "varchar", length: "2" },
          { name: "template", type: "varchar" },
          { name: "message_id", type: "varchar" },
          { name: "status", type: "varchar" },
          { name: "error", type: "varchar", isNullable: true },
          { name: "response_code", type: "integer", isNullable: true },
          { name: "started_at", type: "timestamptz" },
          { name: "finished_at", type: "timestamptz", isNullable: true },
        ],
        foreignKeys: [
          {
            name: "fk_mail_submission_account",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
        indices: [
          { name: "ix_mail_submission_started", columnNames: ["started_at"] },
          { name: "ix_mail_submission_account", columnNames: ["account_id"] },
        ],
      }),
    );
  }
  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(mailSubmission).exists())
      throw new Error("Refusing to discard mail submission history.");
    await runner.dropTable(name);
  }
}
