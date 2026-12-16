import {
  IsNull,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { ownerDeletionLedger } from "../owner-deletion-ledger.js";

const tableName = "operations_owner_deletion_ledger";

export class OwnerDeletionPurge1765756806810 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      tableName,
      new TableColumn({
        name: "purged_at",
        type: "timestamptz",
        isNullable: true,
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(ownerDeletionLedger)
        .existsBy({ purgedAt: Not(IsNull()) })
    ) {
      throw new Error("Refusing to discard account purge completion records.");
    }
    await runner.dropColumn(tableName, "purged_at");
  }
}
