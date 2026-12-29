import {
  Table,
  TableColumn,
  TableIndex,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { usageReportBuckets } from "../customer-usage-report.js";

const source = "usage_customer_hour";
const reports = "usage_report_bucket";
const state = "usage_refresh_state";
const pendingIndex = "ix_usage_customer_hour_pending";

export class UsageReport1765756806680 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumns(source, [
      new TableColumn({
        name: "report_pending",
        type: "boolean",
        default: true,
      }),
      new TableColumn({ name: "published", type: "jsonb", isNullable: true }),
    ]);
    await runner.createIndex(
      source,
      new TableIndex({ name: pendingIndex, columnNames: ["report_pending"] }),
    );
    await runner.createTable(
      new Table({
        name: reports,
        columns: [
          { name: "account_id", type: "uuid", isPrimary: true },
          { name: "scope", type: "varchar", isPrimary: true },
          { name: "owner_id", type: "uuid", isPrimary: true },
          { name: "period", type: "varchar", isPrimary: true },
          { name: "period_start", type: "timestamptz", isPrimary: true },
          { name: "surface", type: "varchar", isPrimary: true },
          { name: "requests", type: "bigint" },
          { name: "page_views", type: "bigint" },
          { name: "confirmed_bytes", type: "bigint" },
        ],
        indices: [
          {
            name: "ix_usage_report_retention",
            columnNames: ["period", "period_start"],
          },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: state,
        columns: [
          { name: "id", type: "varchar", isPrimary: true },
          { name: "refreshed_at", type: "timestamptz", isNullable: true },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(usageReportBuckets).exists())
      throw new Error("Refusing to discard published customer usage reports.");
    await runner.dropTable(state);
    await runner.dropTable(reports);
    await runner.dropIndex(source, pendingIndex);
    await runner.dropColumns(source, ["published", "report_pending"]);
  }
}
