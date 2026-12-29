import {
  Table,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { publishingSites } from "../publishing-site.js";
import { siteVersions } from "../site-version.js";
import { Not, IsNull } from "typeorm";

export class VersionRetention1765756806630 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.addColumn(
      "publishing_site_version",
      new TableColumn({
        name: "trash_expires_at",
        type: "timestamptz",
        isNullable: true,
      }),
    );
    await runner.createTable(
      new Table({
        name: "publishing_site",
        columns: [
          { name: "site_id", type: "uuid", isPrimary: true },
          { name: "last_version_number", type: "integer" },
          { name: "version_limit", type: "integer" },
          { name: "applied_version_limit", type: "integer" },
          { name: "live_version_id", type: "uuid", isNullable: true },
        ],
        foreignKeys: [
          {
            columnNames: ["site_id"],
            referencedTableName: "sites_site",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (
      (await runner.manager.getRepository(publishingSites).exists()) ||
      (await runner.manager
        .getRepository(siteVersions)
        .existsBy({ trashExpiresAt: Not(IsNull()) }))
    )
      throw new Error(
        "Refusing to discard publication, version sequence or trash state.",
      );
    await runner.dropTable("publishing_site");
    await runner.dropColumn("publishing_site_version", "trash_expires_at");
  }
}
