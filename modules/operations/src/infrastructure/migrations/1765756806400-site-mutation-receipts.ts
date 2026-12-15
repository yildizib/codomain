import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

export class SiteMutationReceipts1765756806400 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "operations_site_mutation_receipt",
        columns: [
          { name: "account_id", type: "uuid", isPrimary: true },
          { name: "request_key", type: "uuid", isPrimary: true },
          { name: "fingerprint", type: "varchar", length: "64" },
          { name: "result", type: "text", isNullable: true },
          { name: "expires_at", type: "timestamptz" },
        ],
        indices: [
          {
            name: "ix_site_mutation_receipt_expiry",
            columnNames: ["expires_at"],
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (await runner.manager.getRepository("SiteMutationReceipt").count())
      throw new Error("Refusing to drop retained site mutation receipts.");
    await runner.dropTable("operations_site_mutation_receipt");
  }
}
