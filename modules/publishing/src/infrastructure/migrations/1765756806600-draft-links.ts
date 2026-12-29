import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { draftLinks } from "../draft-links.js";

export class DraftLinks1765756806600 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "publishing_draft_link",
        columns: [
          { name: "token", type: "varchar", length: "48", isPrimary: true },
          { name: "active_site_id", type: "uuid", isNullable: true },
          { name: "draft_id", type: "uuid" },
          { name: "generation", type: "integer" },
        ],
        uniques: [
          {
            name: "uq_publishing_active_draft_link",
            columnNames: ["active_site_id"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository(draftLinks).exists())
      throw new Error("Refusing to discard active or retired draft links.");
    await runner.dropTable("publishing_draft_link");
  }
}
