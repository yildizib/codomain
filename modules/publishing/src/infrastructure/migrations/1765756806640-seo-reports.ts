import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { seoReports } from "../seo-report.js";

export class SeoReports1765756806640 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "publishing_seo_report",
        columns: [
          { name: "version_id", type: "uuid", isPrimary: true },
          { name: "status", type: "varchar" },
          { name: "report", type: "jsonb", isNullable: true },
          { name: "claim_id", type: "uuid", isNullable: true },
          { name: "attempts", type: "integer" },
          { name: "next_at", type: "timestamptz" },
          { name: "analyzed_at", type: "timestamptz", isNullable: true },
        ],
        indices: [
          { name: "ix_publishing_seo_due", columnNames: ["status", "next_at"] },
        ],
        foreignKeys: [
          {
            columnNames: ["version_id"],
            referencedTableName: "publishing_site_version",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository(seoReports).exists())
      throw new Error("Refusing to discard queued or retained SEO reports.");
    await runner.dropTable("publishing_seo_report");
  }
}
