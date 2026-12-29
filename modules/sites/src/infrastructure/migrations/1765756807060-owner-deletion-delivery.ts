import {
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";

const table = "sites_site";
const column = "online_before_owner_deletion";

export class OwnerDeletionDelivery1765756807060 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      table,
      new TableColumn({ name: column, type: "boolean", default: false }),
    );
  }

  async down(runner: QueryRunner) {
    await runner.dropColumn(table, column);
  }
}
