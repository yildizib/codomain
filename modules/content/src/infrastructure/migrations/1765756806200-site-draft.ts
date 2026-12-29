import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { siteDraft } from "../site-draft.js";

export class SiteDraft1765756806200 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "content_site_draft",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "site_id", type: "uuid" },
          { name: "revision", type: "integer" },
          { name: "created_at", type: "timestamptz" },
        ],
        uniques: [{ name: "uq_content_site_draft", columnNames: ["site_id"] }],
        foreignKeys: [
          {
            name: "fk_content_draft_site",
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
    if (await runner.manager.getRepository(siteDraft).count())
      throw new Error("Refusing to drop customer drafts.");
    await runner.dropTable("content_site_draft");
  }
}
