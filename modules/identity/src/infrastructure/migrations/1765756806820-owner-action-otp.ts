import {
  Not,
  TableColumn,
  TableIndex,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { loginChallenge } from "../account-schema.js";

const tableName = "identity_login_challenge";
const indexName = "ix_identity_owner_action_challenge";

export class OwnerActionOtp1765756806820 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      tableName,
      new TableColumn({
        name: "purpose",
        type: "varchar",
        default: "'login'",
      }),
    );
    await runner.createIndex(
      tableName,
      new TableIndex({
        name: indexName,
        columnNames: ["account_id", "purpose", "expires_at"],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(loginChallenge)
        .existsBy({ purpose: Not("login") })
    ) {
      throw new Error(
        "Refusing to roll back pending privacy action verification.",
      );
    }
    await runner.dropIndex(tableName, indexName);
    await runner.dropColumn(tableName, "purpose");
  }
}
