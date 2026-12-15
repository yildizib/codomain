import {
  IsNull,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { passwordAccount } from "../account-schema.js";

export class OwnerDeletionDeadline1765756806780 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      "identity_account",
      new TableColumn({
        name: "deletion_due_at",
        type: "timestamptz",
        isNullable: true,
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(passwordAccount)
        .existsBy({ deletionDueAt: Not(IsNull()) })
    ) {
      throw new Error("Refusing to discard pending account deletions.");
    }
    await runner.dropColumn("identity_account", "deletion_due_at");
  }
}
