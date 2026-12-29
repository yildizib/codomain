import {
  Table,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { uploadDefaults } from "../../domain/upload-manifest.js";
import { uploadPolicy } from "../upload-policy.js";

const policy = "content_upload_policy";
const sessions = "content_upload_session";
const processing = "processing_seconds";
const leases = "content_draft_lease";
const inactivity = "inactivity_seconds";

export class UploadPolicy1765756807030 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: policy,
        columns: [
          { name: "scope", type: "varchar", length: "36", isPrimary: true },
          { name: "resource", type: "varchar", length: "32", isPrimary: true },
          { name: "value", type: "integer" },
        ],
      }),
    );
    await runner.addColumn(
      sessions,
      new TableColumn({
        name: processing,
        type: "integer",
        default: uploadDefaults.processingSeconds,
      }),
    );
    await runner.addColumn(
      leases,
      new TableColumn({
        name: inactivity,
        type: "integer",
        isNullable: true,
      }),
    );
  }
  async down(runner: QueryRunner) {
    if (
      (await runner.manager.getRepository(uploadPolicy).exists()) ||
      (await runner.manager.getRepository("UploadSession").exists()) ||
      (await runner.manager.getRepository("DraftLease").exists())
    )
      throw new Error(
        "Refusing to discard upload policies or in-flight limits.",
      );
    await runner.dropColumn(sessions, processing);
    await runner.dropColumn(leases, inactivity);
    await runner.dropTable(policy);
  }
}
