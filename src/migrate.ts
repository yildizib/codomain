import "reflect-metadata";
import { database } from "./database";
async function main() {
  const db = database();
  await db.initialize();
  await db.runMigrations({ transaction: "all" });
  await db.destroy();
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
