import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { siteDeletionLedger } from "../site-deletion-ledger.js";

export class SiteDeletionLedger1765756806520 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "operations_site_deletion",
        columns: [
          { name: "site_id", type: "uuid", isPrimary: true },
          { name: "requested_at", type: "timestamptz" },
          { name: "protected_at", type: "timestamptz", isNullable: true },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository(siteDeletionLedger).count())
      throw new Error("Refusing to drop permanent site deletion records.");
    await runner.dropTable("operations_site_deletion");
  }
}
