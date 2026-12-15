import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { identityWorkerModule } from "./identity-worker.js";

@Module({})
class WorkerModule {}

async function startWorker(): Promise<void> {
  const identity = identityWorkerModule(process.env);
  const worker = await NestFactory.createApplicationContext(
    {
      module: WorkerModule,
      imports: identity ? [identity] : [],
    },
    {
      abortOnError: false,
      logger: false,
    },
  );
  worker.enableShutdownHooks();
}

void startWorker().catch(() => {
  console.error("Worker startup failed.");
  process.exitCode = 1;
});
