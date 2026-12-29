import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { notificationRetention } from "../notification-retention.js";

const name = "communications_notification_retention";
export class NotificationRetention1765756806770 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name,
        columns: [
          { name: "key", type: "varchar", isPrimary: true },
          { name: "days", type: "integer" },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(notificationRetention).exists()) {
      throw new Error("Refusing to discard configured notification retention.");
    }
    await runner.dropTable(name);
  }
}
