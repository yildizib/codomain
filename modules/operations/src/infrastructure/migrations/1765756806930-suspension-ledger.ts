import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { suspensionLedger } from "../suspension-ledger.js";

const table = "operations_suspension_ledger";

export class SuspensionLedger1765756806930 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          {
            name: "sequence",
            type: "bigint",
            isGenerated: true,
            generationStrategy: "increment",
            isUnique: true,
          },
          { name: "account_id", type: "uuid" },
          { name: "site_id", type: "uuid", isNullable: true },
          { name: "suspended_at", type: "timestamptz", isNullable: true },
          { name: "ends_at", type: "timestamptz", isNullable: true },
          { name: "occurred_at", type: "timestamptz" },
          { name: "protected_at", type: "timestamptz", isNullable: true },
          { name: "kind", type: "varchar", default: "'suspension'" },
          { name: "session_version", type: "integer", isNullable: true },
          {
            name: "password_renewal_required",
            type: "boolean",
            isNullable: true,
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(suspensionLedger).count())
      throw new Error("Refusing to discard suspension recovery records.");
    await runner.dropTable(table);
  }
}
