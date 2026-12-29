import {
  IsNull,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { customerNotifications } from "../customer-notification-inbox.js";

const table = "communications_customer_notification";

export class ArchiveReadyNotification1765756806840 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      table,
      new TableColumn({ name: "archive_id", type: "uuid", isNullable: true }),
    );
    await runner.changeColumn(
      table,
      "quota",
      new TableColumn({ name: "quota", type: "jsonb", isNullable: true }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(customerNotifications)
        .existsBy({ archiveId: Not(IsNull()) })
    )
      throw new Error("Refusing to discard existing archive notifications.");
    await runner.changeColumn(
      table,
      "quota",
      new TableColumn({ name: "quota", type: "jsonb" }),
    );
    await runner.dropColumn(table, "archive_id");
  }
}
