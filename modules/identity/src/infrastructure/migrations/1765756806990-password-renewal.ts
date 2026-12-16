import {
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { passwordAccount } from "../account-schema.js";

const table = "identity_account";
const column = "password_renewal_required";

export class PasswordRenewal1765756806990 implements MigrationInterface {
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
        .existsBy({ passwordRenewalRequired: true })
    )
      throw new Error(
        "Refusing to discard pending password renewal requirements.",
      );
    await runner.dropColumn(table, column);
  }
}
