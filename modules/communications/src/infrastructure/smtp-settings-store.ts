import { EntitySchema, type DataSource, type EntityManager } from "typeorm";

export interface SmtpSettingsRow {
  id: number;
  envelope: string | null;
}

export const smtpSettings = new EntitySchema<SmtpSettingsRow>({
  name: "SmtpSettings",
  tableName: "communications_smtp_settings",
  columns: {
    id: { type: "integer", primary: true },
    envelope: { type: "text", nullable: true },
  },
});

export async function activateSmtpForSetup(
  manager: EntityManager,
  envelope: string,
) {
  const settings = manager.getRepository(smtpSettings);
  const result = await settings.update(1, { envelope });
  if (result.affected !== 1)
    throw new Error("SMTP configuration is not initialized.");
}

export class PostgresSmtpSettings {
  constructor(private readonly database: DataSource) {}

  async active(): Promise<string | null> {
    const settings = await this.database
      .getRepository(smtpSettings)
      .findOneByOrFail({ id: 1 });
    return settings.envelope;
  }

  repair(
    previous: string | null,
    proposed: string | undefined,
    audit: (
      manager: EntityManager,
      outcome: "succeeded" | "denied" | "failed",
    ) => Promise<void>,
    authorize?: (manager: EntityManager) => Promise<boolean>,
  ): Promise<boolean> {
    return this.database.transaction(async (manager) => {
      if (authorize && !(await authorize(manager))) {
        await audit(manager, "denied");
        return false;
      }
      const settings = manager.getRepository(smtpSettings);
      const current = await settings.findOneOrFail({
        where: { id: 1 },
        lock: { mode: "pessimistic_write" },
      });
      const changed =
        proposed !== undefined &&
        previous !== null &&
        current.envelope === previous;
      if (changed) await settings.update(1, { envelope: proposed });
      await audit(
        manager,
        changed ? "succeeded" : proposed ? "denied" : "failed",
      );
      return changed;
    });
  }
}
