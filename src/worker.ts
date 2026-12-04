import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { database } from "./database";

@Module({})
class WorkerModule {}
async function main() {
  const db = database();
  await db.initialize();
  const app = await NestFactory.createApplicationContext(WorkerModule);
  process.on("SIGTERM", () => {
    void (async () => {
      await app.close();
      await db.destroy();
    })();
  });
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
