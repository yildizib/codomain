import {
  IsNull,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { sites } from "../site-schema.js";

const table = "sites_site";
const column = "administrator_deletion_due_at";

export class AdministratorSiteDeletion1765756806980 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      table,
      new TableColumn({ name: column, type: "timestamptz", isNullable: true }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(sites)
        .existsBy({ administratorDeletionDueAt: Not(IsNull()) })
    )
      throw new Error(
        "Refusing to discard scheduled administrator site deletions.",
      );
    await runner.dropColumn(table, column);
  }
}
