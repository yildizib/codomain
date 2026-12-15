import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { startHttpProcess } from "@codomain/bootstrap";

@Module({})
class ApiModule {}

void startHttpProcess(
  () => NestFactory.create(ApiModule, { abortOnError: false, logger: false }),
  3001,
).catch(() => {
  console.error("API startup failed.");
  process.exitCode = 1;
});
