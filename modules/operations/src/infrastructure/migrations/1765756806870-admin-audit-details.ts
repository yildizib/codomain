import {
  IsNull,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { adminAudit } from "../admin-audit.js";

const table = "operations_admin_audit";

export class AdminAuditDetails1765756806870 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      table,
      new TableColumn({ name: "details", type: "jsonb", isNullable: true }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(adminAudit)
        .existsBy({ details: Not(IsNull()) })
    )
      throw new Error("Refusing to discard retained audit details.");
    await runner.dropColumn(table, "details");
  }
}
