import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { siteActivity } from "../site-activity.js";

export class SiteActivity1765756806300 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "operations_site_activity",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "site_id", type: "uuid" },
          { name: "channel", type: "varchar" },
          { name: "action", type: "varchar" },
          { name: "occurred_at", type: "timestamptz" },
        ],
        indices: [
          {
            name: "ix_operations_site_activity_owner_time",
            columnNames: ["account_id", "occurred_at"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository(siteActivity).count())
      throw new Error("Refusing to drop site activity records.");
    await runner.dropTable("operations_site_activity");
  }
}
