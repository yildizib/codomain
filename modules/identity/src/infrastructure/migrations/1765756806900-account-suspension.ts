import {
  IsNull,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { passwordAccount } from "../account-schema.js";

const table = "identity_account";

export class AccountSuspension1765756806900 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumns(table, [
      new TableColumn({
        name: "suspended_at",
        type: "timestamptz",
        isNullable: true,
      }),
      new TableColumn({
        name: "suspension_ends_at",
        type: "timestamptz",
        isNullable: true,
      }),
      new TableColumn({
        name: "suspension_cleanup_pending",
        type: "boolean",
        default: false,
      }),
    ]);
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(passwordAccount)
        .existsBy([
          { suspendedAt: Not(IsNull()) },
          { suspensionCleanupPending: true },
        ])
    )
      throw new Error("Refusing to discard account suspension state.");
    await runner.dropColumns(table, [
      "suspended_at",
      "suspension_ends_at",
      "suspension_cleanup_pending",
    ]);
  }
}
