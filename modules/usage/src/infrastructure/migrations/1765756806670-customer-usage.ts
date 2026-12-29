import {
  Table,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { customerUsageHours } from "../customer-usage.js";

export class CustomerUsage1765756806670 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: "usage_customer_hour",
        columns: [
          { name: "account_id", type: "uuid", isPrimary: true },
          { name: "site_id", type: "uuid", isPrimary: true },
          { name: "hour", type: "timestamptz", isPrimary: true },
          { name: "surface", type: "varchar", isPrimary: true },
          { name: "requests", type: "bigint", default: 0 },
          { name: "page_views", type: "bigint", default: 0 },
          { name: "confirmed_bytes", type: "bigint", default: 0 },
        ],
        indices: [
          { name: "ix_usage_customer_hour_hour", columnNames: ["hour"] },
        ],
      }),
    );
    await runner.addColumn(
      "usage_traffic_transfer",
      new TableColumn({
        name: "usage_hour",
        type: "timestamptz",
        isNullable: true,
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(customerUsageHours).exists())
      throw new Error("Refusing to discard recorded customer usage.");
    await runner.dropColumn("usage_traffic_transfer", "usage_hour");
    await runner.dropTable("usage_customer_hour");
  }
}
