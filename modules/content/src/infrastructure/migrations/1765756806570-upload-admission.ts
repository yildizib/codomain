import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

export class UploadAdmission1765756806570 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "content_verified_blob",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "account_id", type: "uuid" },
          { name: "sha256", type: "varchar", length: "64" },
          { name: "size", type: "integer" },
        ],
        uniques: [{ columnNames: ["account_id", "sha256"] }],
      }),
    );
    await runner.createTable(
      new Table({
        name: "content_file_reference",
        columns: [
          { name: "snapshot_id", type: "uuid", isPrimary: true },
          { name: "path", type: "varchar", length: "1024", isPrimary: true },
          { name: "blob_id", type: "uuid" },
          { name: "site_id", type: "uuid" },
          { name: "account_id", type: "uuid" },
        ],
        indices: [
          { columnNames: ["account_id", "site_id"] },
          { columnNames: ["blob_id"] },
        ],
        foreignKeys: [
          {
            columnNames: ["blob_id"],
            referencedTableName: "content_verified_blob",
            referencedColumnNames: ["id"],
          },
          {
            columnNames: ["site_id"],
            referencedTableName: "sites_site",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "content_upload_session",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          ...[
            "account_id",
            "site_id",
            "draft_id",
            "lease_id",
            "work_session_id",
            "token_id",
          ].map((name) => ({ name, type: "uuid" })),
          ...["revision", "account_reserved", "site_reserved"].map((name) => ({
            name,
            type: "integer",
          })),
          { name: "files", type: "jsonb" },
          { name: "missing", type: "jsonb" },
          { name: "account_limit", type: "bigint" },
          { name: "site_limit", type: "bigint", isNullable: true },
          { name: "expires_at", type: "timestamptz" },
          { name: "processing_until", type: "timestamptz", isNullable: true },
        ],
        indices: [
          { columnNames: ["account_id", "expires_at"] },
          { columnNames: ["expires_at"] },
        ],
        foreignKeys: [
          {
            columnNames: ["draft_id"],
            referencedTableName: "content_site_draft",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "content_upload_blob_pin",
        columns: [
          { name: "upload_id", type: "uuid", isPrimary: true },
          { name: "blob_id", type: "uuid", isPrimary: true },
        ],
        indices: [{ columnNames: ["blob_id"] }],
        foreignKeys: [
          {
            columnNames: ["upload_id"],
            referencedTableName: "content_upload_session",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
          {
            columnNames: ["blob_id"],
            referencedTableName: "content_verified_blob",
            referencedColumnNames: ["id"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const entity of ["UploadSession", "FileReference", "VerifiedBlob"]) {
      if (await runner.manager.getRepository(entity).count())
        throw new Error("Refusing to discard upload or content records.");
    }
    await runner.dropTable("content_upload_blob_pin");
    await runner.dropTable("content_upload_session");
    await runner.dropTable("content_file_reference");
    await runner.dropTable("content_verified_blob");
  }
}
