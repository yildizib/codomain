import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

export class CriticalJobs1765756800000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "critical_operation",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "status", type: "varchar" },
          { name: "started_at", type: "timestamptz", isNullable: true },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "critical_dispatch",
        columns: [
          { name: "operation_id", type: "uuid", isPrimary: true },
          { name: "created_at", type: "timestamptz" },
          { name: "dispatched_at", type: "timestamptz", isNullable: true },
        ],
        foreignKeys: [
          {
            columnNames: ["operation_id"],
            referencedTableName: "critical_operation",
            referencedColumnNames: ["id"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    const operations = await runner.manager
      .getRepository("CriticalOperation")
      .count();
    if (operations > 0)
      throw new Error("Refusing to drop recorded critical operations.");
    await runner.dropTable("critical_dispatch");
    await runner.dropTable("critical_operation");
  }
}
