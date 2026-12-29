import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { storageLimits } from "../storage-capacity.js";

export class StorageLimits1765756806580 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "usage_storage_limit",
        columns: [
          { name: "scope", type: "varchar", isPrimary: true },
          { name: "owner_id", type: "uuid", isPrimary: true },
          { name: "bytes", type: "bigint" },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository(storageLimits).count())
      throw new Error("Refusing to discard configured storage limits.");
    await runner.dropTable("usage_storage_limit");
  }
}
