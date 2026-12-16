import {
  Table,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { ownerExportPolicies } from "../owner-export-policy.js";
import { ownerExports } from "../owner-export.js";

const exportTable = "operations_owner_export";
const policyTable = "operations_owner_export_policy";

export class OwnerExportPolicy1765756806850 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: policyTable,
        columns: [
          { name: "scope", type: "varchar", length: "36", isPrimary: true },
          { name: "account_id", type: "uuid", isNullable: true },
          { name: "cooldown_hours", type: "integer", isNullable: true },
          { name: "account_restricted", type: "boolean", default: false },
          {
            name: "restricted_site_ids",
            type: "uuid",
            isArray: true,
            default: "'{}'",
          },
        ],
        foreignKeys: [
          {
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
    await runner.addColumn(
      exportTable,
      new TableColumn({
        name: "included_site_ids",
        type: "uuid",
        isArray: true,
        isNullable: true,
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      (await runner.manager.getRepository(ownerExportPolicies).exists()) ||
      (await runner.manager.getRepository(ownerExports).exists())
    )
      throw new Error(
        "Refusing to remove export scope from existing requests or policies.",
      );
    await runner.dropColumn(exportTable, "included_site_ids");
    await runner.dropTable(policyTable);
  }
}
