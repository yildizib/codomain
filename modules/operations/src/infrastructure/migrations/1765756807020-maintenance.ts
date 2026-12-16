import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { maintenanceWindows } from "../maintenance.js";

const table = "operations_maintenance_window";

export class Maintenance1765756807020 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "surface", type: "varchar", length: "32", isPrimary: true },
          { name: "starts_at", type: "timestamptz" },
          { name: "ends_at", type: "timestamptz" },
          { name: "description", type: "jsonb" },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(maintenanceWindows).exists())
      throw new Error("Refusing to discard scheduled maintenance.");
    await runner.dropTable(table);
  }
}
