import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { versionLimits } from "../version-limit.js";

const table = "publishing_version_limit";
export class VersionLimit1765756807040 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "scope", type: "varchar", length: "36", isPrimary: true },
          { name: "value", type: "integer" },
        ],
      }),
    );
  }
  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(versionLimits).exists())
      throw new Error("Refusing to discard configured version limits.");
    await runner.dropTable(table);
  }
}
