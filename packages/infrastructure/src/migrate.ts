import { createLocalDataSource } from "./database.js";

async function migrate(): Promise<void> {
  const database = createLocalDataSource(process.env);
  await database.initialize();
  try {
    await database.runMigrations();
    console.log("TypeORM migration check completed.");
  } finally {
    await database.destroy();
  }
}

void migrate().catch(() => {
  console.error("Local database migration failed.");
  process.exitCode = 1;
});
