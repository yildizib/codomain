import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { ownerDeletionLedger } from "../owner-deletion-ledger.js";

const tableName = "operations_owner_deletion_ledger";

export class OwnerDeletionLedger1765756806790 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: tableName,
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          {
            name: "sequence",
            type: "bigint",
            isGenerated: true,
            generationStrategy: "increment",
          },
          { name: "account_id", type: "uuid" },
          { name: "state", type: "varchar" },
          { name: "due_at", type: "timestamptz", isNullable: true },
          { name: "occurred_at", type: "timestamptz" },
          { name: "protected_at", type: "timestamptz", isNullable: true },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(ownerDeletionLedger).exists()) {
      throw new Error("Refusing to discard account deletion recovery records.");
    }
    await runner.dropTable(tableName);
  }
}
