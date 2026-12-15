import {
  IsNull,
  Not,
  TableColumn,
  TableIndex,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { passwordAccount } from "../account-schema.js";

const tableName = "identity_account";
const indexName = "ix_identity_owner_deletion_due";

export class PermanentOwnerDeletion1765756806800 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      tableName,
      new TableColumn({
        name: "deletion_started_at",
        type: "timestamptz",
        isNullable: true,
      }),
    );
    await runner.createIndex(
      tableName,
      new TableIndex({
        name: indexName,
        columnNames: ["deletion_started_at", "deletion_due_at", "id"],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager.getRepository(passwordAccount).existsBy({
        deletionStartedAt: Not(IsNull()),
      })
    )
      throw new Error("Refusing to discard permanent account deletion state.");
    await runner.dropIndex(tableName, indexName);
    await runner.dropColumn(tableName, "deletion_started_at");
  }
}
