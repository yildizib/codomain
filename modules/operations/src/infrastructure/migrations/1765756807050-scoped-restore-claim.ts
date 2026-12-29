import {
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";

const table = "operations_scoped_restore_authorization";

export class ScopedRestoreClaim1765756807050 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      table,
      new TableColumn({
        name: "claimed_at",
        type: "timestamptz",
        isNullable: true,
      }),
    );
  }

  async down(runner: QueryRunner) {
    await runner.dropColumn(table, "claimed_at");
  }
}
