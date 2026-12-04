import "reflect-metadata";
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { database } from "./database";

const db = database();
@Controller()
class McpController {
  @Get("health")
  async health() {
    await db.query("SELECT 1");
    return { ready: true };
  }
}
@Module({ controllers: [McpController] })
class McpModule {}
async function main() {
  await db.initialize();
  const app = await NestFactory.create(McpModule);
  await app.listen(3001, "0.0.0.0");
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
