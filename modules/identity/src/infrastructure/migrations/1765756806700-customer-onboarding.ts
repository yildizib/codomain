import {
  Not,
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { passwordAccount } from "../account-schema.js";

export class CustomerOnboarding1765756806700 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumns("identity_account", [
      new TableColumn({
        name: "onboarding_step",
        type: "varchar",
        default: "'intro'",
      }),
      new TableColumn({
        name: "onboarding_status",
        type: "varchar",
        default: "'active'",
      }),
    ]);
  }

  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(passwordAccount)
        .existsBy([
          { onboardingStep: Not("intro") },
          { onboardingStatus: Not("active") },
        ])
    ) {
      throw new Error(
        "Refusing to discard saved customer onboarding progress.",
      );
    }
    await runner.dropColumns("identity_account", [
      "onboarding_step",
      "onboarding_status",
    ]);
  }
}
