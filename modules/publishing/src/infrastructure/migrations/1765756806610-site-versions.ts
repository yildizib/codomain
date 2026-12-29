import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { siteVersions } from "../site-version.js";

export class SiteVersions1765756806610 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "publishing_site_version",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "site_id", type: "uuid" },
          { name: "number", type: "integer" },
          { name: "description", type: "varchar", length: "500" },
          { name: "fingerprint", type: "varchar", length: "64" },
          { name: "settings", type: "jsonb" },
          { name: "created_at", type: "timestamptz" },
          { name: "preview_token", type: "varchar", length: "48" },
          { name: "preview_generation", type: "integer" },
          { name: "preview_revoked", type: "boolean" },
        ],
        uniques: [
          {
            name: "uq_publishing_site_version_number",
            columnNames: ["site_id", "number"],
          },
          {
            name: "uq_publishing_preview_token",
            columnNames: ["preview_token"],
          },
        ],
        indices: [{ columnNames: ["site_id", "fingerprint"] }],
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
    if (await runner.manager.getRepository(siteVersions).exists())
      throw new Error(
        "Refusing to discard retained versions and preview state.",
      );
    await runner.dropTable("publishing_site_version");
  }
}
