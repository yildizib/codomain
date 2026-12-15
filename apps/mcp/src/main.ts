import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { startHttpProcess } from "@codomain/bootstrap";

@Module({})
class McpModule {}

void startHttpProcess(
  () => NestFactory.create(McpModule, { abortOnError: false, logger: false }),
  3002,
).catch(() => {
  console.error("MCP startup failed.");
  process.exitCode = 1;
});
