import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { customerNotifications } from "../customer-notification-inbox.js";

const name = "communications_customer_notification";
export class CustomerNotification1765756806720 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name,
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "source_key", type: "varchar" },
          { name: "quota", type: "jsonb" },
          { name: "occurred_at", type: "timestamptz" },
          { name: "expires_at", type: "timestamptz" },
          { name: "read_at", type: "timestamptz", isNullable: true },
          { name: "deleted_at", type: "timestamptz", isNullable: true },
        ],
        uniques: [
          {
            name: "uq_customer_notification_source",
            columnNames: ["account_id", "source_key"],
          },
        ],
        indices: [
          {
            name: "ix_customer_notification_owner_time",
            columnNames: ["account_id", "occurred_at"],
          },
          {
            name: "ix_customer_notification_expiry",
            columnNames: ["expires_at"],
          },
        ],
        foreignKeys: [
          {
            name: "fk_customer_notification_account",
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
    if (await runner.manager.getRepository(customerNotifications).exists()) {
      throw new Error("Refusing to discard customer notifications.");
    }
    await runner.dropTable(name);
  }
}
