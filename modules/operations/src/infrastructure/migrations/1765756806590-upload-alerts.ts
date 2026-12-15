import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { uploadAlerts } from "../upload-alert.js";

export class UploadAlerts1765756806590 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "operations_upload_alert",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "recipient", type: "varchar" },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository(uploadAlerts).count())
      throw new Error("Refusing to discard upload alert records.");
    await runner.dropTable("operations_upload_alert");
  }
}
