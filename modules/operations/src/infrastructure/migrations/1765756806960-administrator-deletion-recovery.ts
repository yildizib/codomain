import {
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { ownerDeletionLedger } from "../owner-deletion-ledger.js";

const table = "operations_owner_deletion_ledger";
const column = "administrator";

export class AdministratorDeletionRecovery1765756806960 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      table,
      new TableColumn({ name: column, type: "boolean", default: false }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(ownerDeletionLedger)
        .existsBy({ administrator: true })
    )
      throw new Error(
        "Refusing to discard administrator deletion recovery state.",
      );
    await runner.dropColumn(table, column);
  }
}
