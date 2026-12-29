import {
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { announcementRelease } from "../announcement-schedule.js";

const release = "communications_announcement_release";
const recipient = "communications_announcement_recipient";
export class AnnouncementHistory1765756807110 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      release,
      new TableColumn({ name: "resurfaced", type: "integer", default: 0 }),
    );
    await runner.addColumns(recipient, [
      new TableColumn({
        name: "email_version",
        type: "integer",
        isNullable: true,
      }),
      new TableColumn({
        name: "email_language",
        type: "varchar",
        length: "2",
        isNullable: true,
      }),
      new TableColumn({
        name: "email_history",
        type: "jsonb",
        default: "'[]'",
      }),
      new TableColumn({
        name: "engagement_history",
        type: "jsonb",
        default: "'[]'",
      }),
    ]);
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(announcementRelease).exists())
      throw new Error(
        "Refusing to discard announcement engagement and delivery history.",
      );
    await runner.dropColumns(recipient, [
      "email_version",
      "email_language",
      "email_history",
      "engagement_history",
    ]);
    await runner.dropColumn(release, "resurfaced");
  }
}
