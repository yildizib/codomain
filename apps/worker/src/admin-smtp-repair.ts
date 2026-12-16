import { readFileSync } from "node:fs";
import { adminSmtpSettingsSchema } from "@codomain/contracts/admin";
import {
  createAdminSmtpMail,
  PostgresSmtpSettings,
} from "@codomain/communications/composition";
import { PostgresAdminAccess } from "@codomain/identity/composition";
import { recordAdminAudit } from "@codomain/operations/composition";
import { createWorkerDatabase } from "./database.js";

async function repairSmtp(): Promise<void> {
  const email = process.argv[2]?.trim().toLowerCase();
  const key = process.env.CODOMAIN_IDENTITY_KEY;
  if (!email || !key || !/^[a-fA-F0-9]{64}$/.test(key)) {
    throw new Error(
      "A verified administrator email and identity key are required.",
    );
  }
  const data: unknown = JSON.parse(readFileSync(0, "utf8"));
  const settings = adminSmtpSettingsSchema.safeParse(data);
  if (!settings.success) throw new Error("Invalid SMTP configuration.");
  const action =
    settings.data.connection.kind === "local"
      ? "smtp.restore-local"
      : "smtp.repair-external";
  const database = createWorkerDatabase(process.env);
  await database.initialize();
  try {
    const mail = createAdminSmtpMail(Buffer.from(key, "hex"), database.manager);
    const administrators = new PostgresAdminAccess(database, recordAdminAudit);
    const settingsStore = new PostgresSmtpSettings(database);
    const administrator = await administrators.findAdmin(email);
    const previous = await settingsStore.active();
    const tested =
      administrator !== null &&
      previous !== null &&
      (await mail.test(settings.data, email, administrator.language));
    const changed = await settingsStore.repair(
      previous,
      tested ? mail.seal(settings.data) : undefined,
      (manager, outcome) =>
        recordAdminAudit(manager, {
          actor: "host-cli",
          action,
          outcome,
          occurredAt: new Date(),
        }),
    );
    if (!changed) throw new Error("SMTP settings could not be changed.");
    console.log("SMTP settings updated.");
  } finally {
    await database.destroy();
  }
}

void repairSmtp().catch(() => {
  console.error("SMTP repair did not complete.");
  process.exitCode = 1;
});
