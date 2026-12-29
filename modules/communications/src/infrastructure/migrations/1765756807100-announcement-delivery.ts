import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { announcementRelease } from "../announcement-schedule.js";

const release = "communications_announcement_release";
const recipient = "communications_announcement_recipient";
export class AnnouncementDelivery1765756807100 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: release,
        columns: [
          { name: "announcement_id", type: "uuid", isPrimary: true },
          { name: "version", type: "integer" },
          { name: "dashboard_version", type: "integer" },
          { name: "starts_at", type: "timestamptz" },
          { name: "ends_at", type: "timestamptz" },
          { name: "settings", type: "jsonb" },
          { name: "prepared_at", type: "timestamptz", isNullable: true },
          { name: "frozen_recipients", type: "integer", isNullable: true },
        ],
        foreignKeys: [
          {
            name: "fk_announcement_release",
            columnNames: ["announcement_id"],
            referencedTableName: "communications_announcement",
            referencedColumnNames: ["id"],
          },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: recipient,
        columns: [
          { name: "announcement_id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid", isPrimary: true },
          ...["dashboard_at", "view_at", "read_at", "dismissed_at"].map(
            (name) => ({
              name,
              type: "timestamptz",
              isNullable: true,
            }),
          ),
          { name: "dismissed_placements", type: "jsonb", default: "'[]'" },
          { name: "language", type: "varchar", length: "2", isNullable: true },
          {
            name: "email_operation_id",
            type: "uuid",
            isUnique: true,
            isNullable: true,
          },
          { name: "email_status", type: "varchar", isNullable: true },
        ],
        foreignKeys: [
          {
            name: "fk_announcement_recipient_release",
            columnNames: ["announcement_id"],
            referencedTableName: release,
            referencedColumnNames: ["announcement_id"],
          },
          {
            name: "fk_announcement_recipient_account",
            columnNames: ["account_id"],
            referencedTableName: "identity_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
        indices: [
          {
            name: "ix_announcement_recipient_owner",
            columnNames: ["account_id", "dashboard_at"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(announcementRelease).exists())
      throw new Error(
        "Refusing to discard announcement schedules and recipient history.",
      );
    await runner.dropTable(recipient);
    await runner.dropTable(release);
  }
}
