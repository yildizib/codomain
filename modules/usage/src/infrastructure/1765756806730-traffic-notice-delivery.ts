import {
  TableColumn,
  TableIndex,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";

const table = "usage_traffic_notice";
const index = "ix_usage_traffic_notice_delivery";
export class TrafficNoticeDelivery1765756806730 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      table,
      new TableColumn({
        name: "delivery_prepared_at",
        type: "timestamptz",
        isNullable: true,
      }),
    );
    await runner.createIndex(
      table,
      new TableIndex({
        name: index,
        columnNames: ["delivery_prepared_at", "occurred_at"],
      }),
    );
  }

  async down(runner: QueryRunner) {
    await runner.dropIndex(table, index);
    await runner.dropColumn(table, "delivery_prepared_at");
  }
}
