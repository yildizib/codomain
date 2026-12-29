import {
  IsNull,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { customerNotifications } from "../customer-notification-inbox.js";

const table = "communications_customer_notification";

export class AdministrativeNotification1765756806970 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumns(table, [
      new TableColumn({
        name: "administrative_id",
        type: "uuid",
        isNullable: true,
        isUnique: true,
      }),
      new TableColumn({
        name: "administrative_kind",
        type: "varchar",
        isNullable: true,
      }),
    ]);
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(customerNotifications)
        .existsBy({ administrativeId: Not(IsNull()) })
    )
      throw new Error("Refusing to discard administrative notifications.");
    await runner.dropColumns(table, [
      "administrative_id",
      "administrative_kind",
    ]);
  }
}
