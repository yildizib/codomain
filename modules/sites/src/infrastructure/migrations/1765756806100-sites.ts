import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { sites } from "../site-schema.js";

export class Sites1765756806100 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "sites_site",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "name", type: "varchar", length: "100" },
          { name: "name_key", type: "text" },
          {
            name: "description",
            type: "varchar",
            length: "500",
            isNullable: true,
          },
          { name: "created_at", type: "timestamptz" },
          { name: "state", type: "varchar" },
        ],
        uniques: [
          {
            name: "uq_sites_owner_name",
            columnNames: ["account_id", "name_key"],
          },
        ],
        foreignKeys: [
          {
            name: "fk_sites_owner",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "RESTRICT",
          },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "sites_hostname_claim",
        columns: [
          {
            name: "label",
            type: "varchar",
            length: "32",
            isPrimary: true,
            primaryKeyConstraintName: "pk_sites_hostname_label",
          },
          { name: "site_id", type: "uuid", isNullable: true },
          { name: "reserved", type: "boolean", default: false },
        ],
        uniques: [
          { name: "uq_sites_current_hostname", columnNames: ["site_id"] },
        ],
        foreignKeys: [
          {
            name: "fk_sites_hostname_site",
            columnNames: ["site_id"],
            referencedTableName: "sites_site",
            referencedColumnNames: ["id"],
            onDelete: "RESTRICT",
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository(sites).count())
      throw new Error("Refusing to drop customer sites.");
    await runner.dropTable("sites_hostname_claim");
    await runner.dropTable("sites_site");
  }
}
