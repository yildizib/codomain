import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  All,
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Param,
  Put,
  Req,
  Res,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { startHttpProcess } from "@codomain/bootstrap";
import {
  contentPersistence,
  PostgresUploadAdmission,
  PrivateUploadFiles,
  readDraftLeaseSeconds,
  UploadTransfer,
} from "@codomain/content/composition";
import {
  identityPersistence,
  lockActiveMcpCredential,
  PostgresMcpCredentials,
} from "@codomain/identity/composition";
import {
  activeMaintenance,
  createLocalDataSource,
  maintenanceUnavailable,
  mcpOperationUpdatesChannel,
} from "@codomain/operations/composition";
import { publishingPersistence } from "@codomain/publishing/composition";
import {
  readPlatformAddresses,
  lockOwnedActiveSite,
  sitesPersistence,
} from "@codomain/sites/composition";
import {
  RedisMcpAdmission,
  readMcpAdmissionLimits,
  lockStorageCapacity,
  usagePersistence,
  claimMcpTrafficNotices,
  claimMcpStorageNotices,
} from "@codomain/usage/composition";
import { Redis } from "ioredis";
import { handleMcpRequest, handleMcpUpload } from "./mcp-http.js";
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
    publishingPersistence,
  ]);
  await database.initialize();
  const redis = new Redis({
    host: env.CODOMAIN_REDIS_HOST ?? "redis",
    maxRetriesPerRequest: 1,
  });
  const admission = new RedisMcpAdmission(redis, (accountId) =>
    readMcpAdmissionLimits(database.manager, accountId),
  );
  const files = new PrivateUploadFiles(
    env.CODOMAIN_UPLOAD_DIRECTORY ?? "/var/lib/codomain/uploads",
  );
  const transfer = (manager: typeof database.manager) =>
    new UploadTransfer(
      new PostgresUploadAdmission(manager, inactivitySeconds, {
        lockCapacity: lockStorageCapacity,
        authorize: async (manager, actor, siteId) =>
          (await lockActiveMcpCredential(manager, actor)) &&
          (await lockOwnedActiveSite(manager, actor.accountId, siteId)),
      }),
      files,
    );
  return {
    database,
    redis,
    origin,
    transfer: transfer(database.manager),
    credentials: new PostgresMcpCredentials(database.manager),
    tools: {
      admission,
      notices: (actor: { tokenId: string; accountId: string }) =>
        database.transaction(async (manager) =>
          (await lockActiveMcpCredential(manager, actor))
            ? claimMcpTrafficNotices(manager, actor, new Date())
            : [],
        ),
      storageNotices: (actor: { tokenId: string; accountId: string }) =>
        database.transaction(async (manager) =>
          (await lockActiveMcpCredential(manager, actor))
            ? claimMcpStorageNotices(manager, actor, new Date())
            : [],
        ),
      call: createMcpSiteTools(
        database,
        admission,
        addresses,
        (accountId) => redis.publish(mcpOperationUpdatesChannel, accountId),
        inactivitySeconds,
        transfer,
        files,
      ),
    },
  };
}
type McpContext = Awaited<ReturnType<typeof createContext>>;

function toolMaintenanceSurface(body: unknown) {
  if (
    typeof body !== "object" ||
    body === null ||
    !("method" in body) ||
    body.method !== "tools/call" ||
    !("params" in body)
  )
    return;
  const params = body.params;
  if (
    typeof params !== "object" ||
    params === null ||
    !("name" in params) ||
    typeof params.name !== "string"
  )
    return;
  if (params.name.startsWith("upload_")) return "uploads";
  if (
    ["version_publish", "site_unpublish", "draft_publish"].includes(params.name)
  )
    return "publishing";
}

@Controller("mcp")
class McpController {
  constructor(@Inject(databaseToken) private readonly context: McpContext) {}

  @Get("health")
  async health() {
    await this.context.redis.ping();
    return { status: "ok" };
  }

  private async unavailable(
    request: IncomingMessage,
    response: ServerResponse,
    surface?: string,
  ) {
    const manager = this.context.database.manager;
    const window =
      (await activeMaintenance(manager, "mcp")) ??
      (surface ? await activeMaintenance(manager, surface) : null);
    if (!window) return false;
    const language = /^tr(?:-|;|,|$)/i.test(
      request.headers["accept-language"] ?? "",
    )
      ? "tr"
      : "en";
    const { headers, body } = maintenanceUnavailable(window, language);
    response
      .writeHead(503, headers)
      .end(request.method === "HEAD" ? undefined : body);
    return true;
  }

  @Put("upload/:siteId/:uploadId/:sha256")
  async upload(
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
    @Param() parameters: unknown,
  ) {
    if (await this.unavailable(request, response, "uploads")) return;
    await handleMcpUpload(
      request,
      response,
      parameters,
      (secret) => this.context.credentials.authenticate(secret),
      this.context.origin,
      this.context.tools.admission,
      this.context.transfer,
    );
  }

  @All()
  async handle(
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
    @Body() body: unknown,
  ) {
    if (await this.unavailable(request, response, toolMaintenanceSurface(body)))
      return;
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
