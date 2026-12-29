import {
  MoreThan,
  Table,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { siteAddressChanges } from "../site-schema.js";

export class SiteLifecycle1765756806500 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.addColumns("sites_site", [
      new TableColumn({
        name: "trash_expires_at",
        type: "timestamptz",
        isNullable: true,
      }),
      new TableColumn({ name: "link_generation", type: "integer", default: 0 }),
    ]);
    await runner.addColumns("sites_hostname_claim", [
      new TableColumn({
        name: "former_site_id",
        type: "uuid",
        isNullable: true,
      }),
      new TableColumn({
        name: "expires_at",
        type: "timestamptz",
        isNullable: true,
      }),
    ]);
    await runner.createTable(
      new Table({
        name: "sites_address_change",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "site_id", type: "uuid" },
          { name: "from_label", type: "varchar", length: "32" },
          { name: "to_label", type: "varchar", length: "32" },
          { name: "changed_at", type: "timestamptz" },
          { name: "reversion", type: "boolean" },
        ],
        indices: [
          {
            name: "ix_sites_address_change_site_time",
            columnNames: ["site_id", "changed_at"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    const changes = await runner.manager
      .getRepository(siteAddressChanges)
      .count();
    if (
      changes > 0 ||
      (await runner.manager
        .getRepository("Site")
        .countBy([
          { state: "trash" },
          { state: "purging" },
          { linkGeneration: MoreThan(0) },
        ]))
    ) {
      throw new Error("Refusing to discard site lifecycle state.");
    }
    await runner.dropTable("sites_address_change");
    await runner.dropColumns("sites_hostname_claim", [
      "former_site_id",
      "expires_at",
    ]);
    await runner.dropColumns("sites_site", [
      "trash_expires_at",
      "link_generation",
    ]);
  }
}
