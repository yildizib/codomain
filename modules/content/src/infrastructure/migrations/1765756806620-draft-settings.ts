import {
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { siteDraft } from "../site-draft.js";

export class DraftSettings1765756806620 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.addColumn(
      "content_site_draft",
      new TableColumn({
        name: "settings",
        type: "jsonb",
        default: "'{}'",
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    const drafts = await runner.manager
      .getRepository(siteDraft)
      .find({ select: { settings: true } });
    if (
      drafts.some(
        ({ settings }) => settings && Object.keys(settings).length > 0,
      )
    )
      throw new Error("Refusing to discard draft settings.");
    await runner.dropColumn("content_site_draft", "settings");
  }
}
