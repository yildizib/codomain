import {
  Table,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { trafficNotices } from "../traffic-notices.js";

const noticeTable = "usage_traffic_notice";
const monthTable = "usage_traffic_month";
const transferTable = "usage_traffic_transfer";

export class TrafficNotice1765756806690 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      monthTable,
      new TableColumn({
        name: "notified_through",
        type: "smallint",
        default: 0,
      }),
    );
    await runner.addColumns(
      transferTable,
      ["notice_site_limit", "notice_pool_limit"].map(
        (name) => new TableColumn({ name, type: "bigint", isNullable: true }),
      ),
    );
    await runner.createTable(
      new Table({
        name: noticeTable,
        columns: [
          { name: "account_id", type: "uuid", isPrimary: true },
          { name: "scope", type: "varchar", isPrimary: true },
          { name: "owner_id", type: "uuid", isPrimary: true },
          { name: "month", type: "varchar", length: "7", isPrimary: true },
          { name: "threshold", type: "smallint", isPrimary: true },
          { name: "used_bytes", type: "varchar", length: "20" },
          { name: "limit_bytes", type: "varchar", length: "20" },
          { name: "occurred_at", type: "timestamptz" },
        ],
        indices: [
          {
            name: "ix_usage_traffic_notice_account_month",
            columnNames: ["account_id", "month"],
          },
        ],
      }),
    );
  }
  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(trafficNotices).exists())
      throw new Error("Refusing to discard recorded traffic notices.");
    await runner.dropTable(noticeTable);
    await runner.dropColumns(transferTable, [
      "notice_site_limit",
      "notice_pool_limit",
    ]);
    await runner.dropColumn(monthTable, "notified_through");
  }
}
