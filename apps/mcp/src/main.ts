import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  All,
  Body,
  Controller,
  Inject,
  Module,
  Req,
  Res,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { startHttpProcess } from "@codomain/bootstrap";
import {
  identityPersistence,
  PostgresMcpCredentials,
} from "@codomain/identity/composition";
import { createLocalDataSource } from "@codomain/operations/composition";
import { handleMcpRequest } from "./mcp-http.js";

const databaseToken = Symbol("MCP database");
type McpDatabase = ReturnType<typeof createLocalDataSource>;

@Controller("mcp")
class McpController {
  constructor(@Inject(databaseToken) private readonly database: McpDatabase) {}

  @All()
  async handle(
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
    @Body() body: unknown,
  ) {
    const credentials = new PostgresMcpCredentials(this.database.manager);
    await handleMcpRequest(
      request,
      response,
      body,
      (secret) => credentials.authenticate(secret),
      process.env.CODOMAIN_MCP_ORIGIN ?? "https://localhost:8443",
    );
  }

  async onApplicationShutdown() {
    await this.database.destroy();
  }
}

@Module({
  controllers: [McpController],
  providers: [
    {
      provide: databaseToken,
      useFactory: async () => {
        const database = createLocalDataSource(process.env, [
          identityPersistence,
        ]);
        await database.initialize();
        return database;
      },
    },
  ],
})
class McpModule {}

void startHttpProcess(
  () => NestFactory.create(McpModule, { abortOnError: false, logger: false }),
  3002,
).catch(() => {
  console.error("MCP startup failed.");
  process.exitCode = 1;
});
