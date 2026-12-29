import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

export class SiteAddressLimit1765756806510 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "usage_site_address_limit",
        columns: [
          { name: "scope", type: "varchar", length: "36", isPrimary: true },
          { name: "limit", type: "integer" },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    const table = await runner.manager
      .getRepository("SiteAddressLimit")
      .count();
    if (table) throw new Error("Refusing to drop configured address limits.");
    await runner.dropTable("usage_site_address_limit");
  }
}
