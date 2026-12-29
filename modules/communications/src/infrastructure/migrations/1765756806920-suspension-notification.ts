import {
  IsNull,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { customerNotifications } from "../customer-notification-inbox.js";

const table = "communications_customer_notification";

export class SuspensionNotification1765756806920 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumns(table, [
      new TableColumn({
        name: "suspension_id",
        type: "uuid",
        isNullable: true,
        isUnique: true,
      }),
      new TableColumn({
        name: "suspension_scope",
        type: "varchar",
        isNullable: true,
      }),
    ]);
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(customerNotifications)
        .existsBy({ suspensionId: Not(IsNull()) })
    )
      throw new Error("Refusing to discard suspension notifications.");
    await runner.dropColumns(table, ["suspension_id", "suspension_scope"]);
  }
}
