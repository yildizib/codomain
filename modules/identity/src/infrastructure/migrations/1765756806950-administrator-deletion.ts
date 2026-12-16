import {
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { passwordAccount } from "../account-schema.js";

const table = "identity_account";
const column = "administrator_deletion";

export class AdministratorDeletion1765756806950 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      table,
      new TableColumn({ name: column, type: "boolean", default: false }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(passwordAccount)
        .existsBy({ administratorDeletion: true })
    )
      throw new Error("Refusing to discard administrator deletion state.");
    await runner.dropColumn(table, column);
  }
}
