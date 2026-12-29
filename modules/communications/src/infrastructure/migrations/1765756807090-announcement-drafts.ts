import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { announcementDraft } from "../announcement-drafts.js";

const draft = "communications_announcement";
const history = "communications_announcement_version";
const revisionColumns = [
  { name: "content", type: "jsonb" },
  { name: "updated_at", type: "timestamptz" },
];

export class AnnouncementDrafts1765756807090 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: draft,
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "version", type: "integer" },
          ...revisionColumns,
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: history,
        columns: [
          { name: "announcement_id", type: "uuid", isPrimary: true },
          { name: "version", type: "integer", isPrimary: true },
          ...revisionColumns,
        ],
        foreignKeys: [
          {
            name: "fk_announcement_version_draft",
            columnNames: ["announcement_id"],
            referencedTableName: draft,
            referencedColumnNames: ["id"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(announcementDraft).exists())
      throw new Error(
        "Refusing to discard announcements and their version history.",
      );
    await runner.dropTable(history);
    await runner.dropTable(draft);
  }
}
