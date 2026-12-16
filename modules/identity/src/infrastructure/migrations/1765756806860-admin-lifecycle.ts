import {
  IsNull,
  MoreThan,
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { adminAccount, adminLoginChallenge } from "../admin-schema.js";

const accounts = "identity_admin_account";
const challenges = "identity_admin_login_challenge";

export class AdminLifecycle1765756806860 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.changeColumn(
      accounts,
      "verified_at",
      new TableColumn({
        name: "verified_at",
        type: "timestamptz",
        isNullable: true,
      }),
    );
    await runner.addColumns(accounts, [
      new TableColumn({
        name: "disabled_at",
        type: "timestamptz",
        isNullable: true,
      }),
      new TableColumn({ name: "session_version", type: "integer", default: 0 }),
    ]);
    await runner.addColumn(
      challenges,
      new TableColumn({ name: "admin_version", type: "integer", default: 0 }),
    );
  }

  async down(runner: QueryRunner) {
    if (
      (await runner.manager
        .getRepository(adminAccount)
        .existsBy([
          { verifiedAt: IsNull() },
          { disabledAt: Not(IsNull()) },
          { sessionVersion: MoreThan(0) },
        ])) ||
      (await runner.manager
        .getRepository(adminLoginChallenge)
        .existsBy({ adminVersion: MoreThan(0) }))
    )
      throw new Error("Refusing to discard administrator access state.");
    await runner.dropColumn(challenges, "admin_version");
    await runner.dropColumns(accounts, ["disabled_at", "session_version"]);
    await runner.changeColumn(
      accounts,
      "verified_at",
      new TableColumn({ name: "verified_at", type: "timestamptz" }),
    );
  }
}
