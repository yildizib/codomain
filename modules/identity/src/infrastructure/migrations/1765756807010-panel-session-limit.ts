import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { panelSessionLimits } from "../panel-session-limit.js";

const table = "identity_panel_session_limit";

export class PanelSessionLimit1765756807010 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: table,
        columns: [
          { name: "scope", type: "varchar", length: "36", isPrimary: true },
          { name: "limit", type: "integer" },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    if (await runner.manager.getRepository(panelSessionLimits).exists())
      throw new Error("Refusing to discard configured panel session limits.");
    await runner.dropTable(table);
  }
}
