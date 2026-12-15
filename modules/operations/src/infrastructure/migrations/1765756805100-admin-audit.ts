import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { adminAudit } from "../admin-audit.js";

export class AdminAudit1765756805100 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "operations_admin_audit",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "occurred_at", type: "timestamptz" },
          { name: "actor", type: "varchar" },
          { name: "action", type: "varchar" },
          { name: "outcome", type: "varchar" },
        ],
        indices: [
          {
            name: "ix_operations_admin_audit_time",
            columnNames: ["occurred_at"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository(adminAudit).count())
      throw new Error("Refusing to drop administrator audit records.");
    await runner.dropTable("operations_admin_audit");
  }
}
