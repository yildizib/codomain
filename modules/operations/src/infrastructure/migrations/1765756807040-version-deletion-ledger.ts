import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { versionDeletionLedger } from "../version-deletion-ledger.js";

const table = "operations_version_deletion";

export class VersionDeletionLedger1765756807040 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "version_id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "site_id", type: "uuid" },
          { name: "version_number", type: "integer" },
          { name: "requested_at", type: "timestamptz" },
          { name: "protected_at", type: "timestamptz", isNullable: true },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(versionDeletionLedger).exists()) {
      throw new Error("Cannot remove retained version deletion evidence.");
    }
    await runner.dropTable(table);
  }
}
