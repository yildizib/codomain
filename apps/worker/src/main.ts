import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Module({})
class WorkerModule {}

async function startWorker(): Promise<void> {
  const worker = await NestFactory.createApplicationContext(WorkerModule, {
    abortOnError: false,
    logger: false,
  });
  worker.enableShutdownHooks();
}

void startWorker().catch(() => {
  console.error("Worker startup failed.");
  process.exitCode = 1;
});
