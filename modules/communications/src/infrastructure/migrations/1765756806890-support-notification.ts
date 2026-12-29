import {
  IsNull,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { customerNotifications } from "../customer-notification-inbox.js";

const table = "communications_customer_notification";

export class SupportNotification1765756806890 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      table,
      new TableColumn({
        name: "support_id",
        type: "uuid",
        isNullable: true,
        isUnique: true,
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(customerNotifications)
        .existsBy({ supportId: Not(IsNull()) })
    )
      throw new Error("Refusing to discard existing support notifications.");
    await runner.dropColumn(table, "support_id");
  }
}
