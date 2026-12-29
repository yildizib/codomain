import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { customerNotificationPreferences } from "../customer-notification-preferences.js";

const name = "communications_customer_notification_preference";
export class NotificationPreferences1765756806710 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name,
        columns: [
          { name: "account_id", type: "uuid", isPrimary: true },
          { name: "type", type: "varchar", isPrimary: true },
          { name: "channel", type: "varchar", isPrimary: true },
          { name: "enabled", type: "boolean" },
        ],
        foreignKeys: [
          {
            name: "fk_customer_notification_preference_account",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(customerNotificationPreferences)
        .exists()
    ) {
      throw new Error("Refusing to discard customer notification preferences.");
    }
    await runner.dropTable(name);
  }
}
