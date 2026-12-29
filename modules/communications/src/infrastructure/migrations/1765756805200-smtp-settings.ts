import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { smtpSettings } from "../smtp-settings-store.js";

export class SmtpSettings1765756805200 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "communications_smtp_settings",
        columns: [
          { name: "id", type: "integer", isPrimary: true },
          { name: "envelope", type: "text", isNullable: true },
        ],
      }),
    );
    await runner.manager
      .getRepository(smtpSettings)
      .insert({ id: 1, envelope: null });
  }

  async down(runner: QueryRunner): Promise<void> {
    const current = await runner.manager
      .getRepository(smtpSettings)
      .findOneBy({ id: 1 });
    if (current?.envelope)
      throw new Error("Refusing to drop active SMTP settings.");
    await runner.dropTable("communications_smtp_settings");
  }
}
