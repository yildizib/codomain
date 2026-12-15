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
import type { NestExpressApplication } from "@nestjs/platform-express";
import { startHttpProcess } from "@codomain/bootstrap";
import {
  contentPersistence,
  readDraftLeaseSeconds,
} from "@codomain/content/composition";
import {
  identityPersistence,
  PostgresMcpCredentials,
} from "@codomain/identity/composition";
import {
  createLocalDataSource,
  mcpOperationUpdatesChannel,
} from "@codomain/operations/composition";
import {
  readPlatformAddresses,
  sitesPersistence,
} from "@codomain/sites/composition";
import {
  RedisMcpAdmission,
  usagePersistence,
} from "@codomain/usage/composition";
import { Redis } from "ioredis";
import { handleMcpRequest } from "./mcp-http.js";
import { createMcpSiteTools } from "./mcp-site-tools.js";

const databaseToken = Symbol("MCP database");
async function createContext(env: NodeJS.ProcessEnv) {
  const inactivitySeconds = readDraftLeaseSeconds(
    env.CODOMAIN_DRAFT_LEASE_SECONDS,
  );
  const origin = env.CODOMAIN_MCP_ORIGIN ?? "https://localhost:8443";
  const addresses = readPlatformAddresses(
    env,
    env.CODOMAIN_PANEL_ORIGIN ?? origin,
  );
  const database = createLocalDataSource(env, [
    identityPersistence,
    sitesPersistence,
    usagePersistence,
    contentPersistence,
  ]);
  await database.initialize();
  const redis = new Redis({
    host: env.CODOMAIN_REDIS_HOST ?? "redis",
    maxRetriesPerRequest: 1,
  });
  const admission = new RedisMcpAdmission(redis);
  return {
    database,
    redis,
    origin,
    credentials: new PostgresMcpCredentials(database.manager),
    tools: {
      admission,
      call: createMcpSiteTools(
        database,
        admission,
        addresses,
        (accountId) => redis.publish(mcpOperationUpdatesChannel, accountId),
        inactivitySeconds,
      ),
    },
  };
}
type McpContext = Awaited<ReturnType<typeof createContext>>;

@Controller("mcp")
class McpController {
  constructor(@Inject(databaseToken) private readonly context: McpContext) {}

  @All()
  async handle(
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
    @Body() body: unknown,
  ) {
    await handleMcpRequest(
      request,
      response,
      body,
      (secret) => this.context.credentials.authenticate(secret),
      this.context.origin,
      this.context.tools,
    );
  }

  async onApplicationShutdown() {
    this.context.redis.disconnect();
    await this.context.database.destroy();
  }
}

@Module({
  controllers: [McpController],
  providers: [
    {
      provide: databaseToken,
      useFactory: () => createContext(process.env),
    },
  ],
})
class McpModule {}

void startHttpProcess(async () => {
  const app = await NestFactory.create<NestExpressApplication>(McpModule, {
    abortOnError: false,
    logger: false,
  });
  app.useBodyParser("json", { limit: "2mb" });
  return app;
}, 3002).catch(() => {
  console.error("MCP startup failed.");
  process.exitCode = 1;
});
