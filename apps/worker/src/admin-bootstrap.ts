import { AdminBootstrap } from "@codomain/identity";
import { activateSmtpForSetup } from "@codomain/communications/composition";
import { recordAdminAudit } from "@codomain/operations/composition";
import {
  passwordIdentitySecurity,
  PostgresAdminBootstrap,
} from "@codomain/identity/composition";
import { createWorkerDatabase } from "./database.js";

async function issueSetupToken(): Promise<void> {
  const database = createWorkerDatabase(process.env);
  await database.initialize();
  try {
    const bootstrap = new AdminBootstrap(
      new PostgresAdminBootstrap(
        database,
        recordAdminAudit,
        activateSmtpForSetup,
      ),
      passwordIdentitySecurity,
    );
    const token = await bootstrap.issue();
    if (!token) {
      console.error("Administrator setup is complete or already in progress.");
      process.exitCode = 1;
      return;
    }
    process.stdout.write(`${token}\n`);
  } finally {
    await database.destroy();
  }
}

void issueSetupToken().catch(() => {
  console.error("Unable to issue the administrator setup token.");
  process.exitCode = 1;
});
