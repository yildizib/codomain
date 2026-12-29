import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { draftLeases } from "../draft-lease-schema.js";

export class DraftLeases1765756806560 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "content_draft_lease",
        columns: [
          { name: "draft_id", type: "uuid", isPrimary: true },
          { name: "id", type: "uuid", isUnique: true },
          { name: "work_session_id", type: "uuid", isUnique: true },
          { name: "token_id", type: "uuid" },
          { name: "activity_expires_at", type: "timestamptz" },
          { name: "released", type: "boolean" },
          { name: "processing_operation_id", type: "uuid", isNullable: true },
          {
            name: "processing_expires_at",
            type: "timestamptz",
            isNullable: true,
          },
        ],
        foreignKeys: [
          {
            name: "fk_content_lease_draft",
            columnNames: ["draft_id"],
            referencedTableName: "content_site_draft",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
        indices: [
          { name: "ix_content_draft_lease_token", columnNames: ["token_id"] },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository(draftLeases).count())
      throw new Error("Refusing to discard draft lease and processing guards.");
    await runner.dropTable("content_draft_lease");
  }
}
