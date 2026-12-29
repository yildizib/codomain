import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import {
  trafficMonths,
  trafficPolicies,
  trafficTransfers,
} from "../traffic-accounting.js";

export class TrafficAccounting1765756806660 implements MigrationInterface {
  async up(runner: QueryRunner) {
    const scopeColumns = [
      { name: "scope", type: "varchar", isPrimary: true },
      { name: "owner_id", type: "uuid", isPrimary: true },
      { name: "month", type: "varchar", length: "7", isPrimary: true },
    ];
    const confirmedBytes = {
      name: "confirmed_bytes",
      type: "bigint",
      default: 0,
    };
    await runner.createTable(
      new Table({
        name: "usage_traffic_month",
        columns: [
          ...scopeColumns,
          confirmedBytes,
          { name: "top_up_bytes", type: "bigint", default: 0 },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "usage_traffic_policy",
        columns: [
          ...scopeColumns,
          { name: "model", type: "varchar", isNullable: true },
          { name: "site_limit", type: "bigint", isNullable: true },
          { name: "pool_limit", type: "bigint", isNullable: true },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "usage_traffic_transfer",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "site_id", type: "uuid" },
          { name: "month", type: "varchar", length: "7" },
          { name: "surface", type: "varchar" },
          confirmedBytes,
          { name: "updated_at", type: "timestamptz", default: "now()" },
        ],
        indices: [
          {
            name: "usage_traffic_transfer_updated_at",
            columnNames: ["updated_at"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    for (const table of [trafficTransfers, trafficPolicies, trafficMonths]) {
      if (await runner.manager.getRepository(table).exists())
        throw new Error("Refusing to discard stored traffic records.");
    }
    await runner.dropTable("usage_traffic_transfer");
    await runner.dropTable("usage_traffic_policy");
    await runner.dropTable("usage_traffic_month");
  }
}
