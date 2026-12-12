import { quotePurchase, confirmPurchase, purchaseStatus } from "./purchases";
import {
  createCustomDomainRequest,
  verifyCustomDomainRequest,
} from "./custom-domains";
import "reflect-metadata";
import {
  All,
  Controller,
  Get,
  Module,
  Put,
  Req,
  Res,
  ServiceUnavailableException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Request, Response } from "express";
import { createHash } from "crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import {
  CallToolResult,
  InitializeRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { database } from "./database";
import { SettingsCache } from "./settings-cache";
import { changeDomainStatus } from "./administration";
import { observeActivity } from "./activity";
import { listVersions, removeVersion } from "./version-retention";
import {
  requestPublication,
  applyPublication,
  PublicationError,
} from "./publication";
import {
  startUpload,
  finalizeUpload,
  getUploadSlot,
  markUploadSlotReady,
  UploadError,
} from "./uploads";
import { UploadContentError, writeQuarantineFile } from "./upload-storage";
import {
  allocateSubdomain,
  checkSubdomainAvailability,
  suggestSubdomain,
  SubdomainError,
} from "./subdomains";

const db = database();
const settings = new SettingsCache(db);
let stopping = false;
const activeOperations = new Set<Promise<boolean>>();
const mcpConnections = new Set<{
  standalone: boolean;
  close: () => Promise<void>;
}>();
let serverCloseFailed = false;

async function trackOperation<T>(
  operation: () => Promise<T>,
  completed: (result: T) => boolean = () => true,
): Promise<T> {
  const pending = operation();
  const outcome = pending.then(completed, () => false);
  activeOperations.add(outcome);
  try {
    return await pending;
  } finally {
    activeOperations.delete(outcome);
  }
}

const publicOrigin = new URL(process.env.PUBLIC_ORIGIN || "");
if (
  publicOrigin.protocol !== "https:" ||
  publicOrigin.pathname !== "/" ||
  publicOrigin.search ||
  publicOrigin.hash ||
  publicOrigin.username ||
  publicOrigin.password
)
  throw new Error("PUBLIC_ORIGIN must be an HTTPS origin");
const quarantineRoot = process.env.QUARANTINE_ROOT;
if (!quarantineRoot) throw new Error("QUARANTINE_ROOT is required");
const identifier = /^[1-9][0-9]{0,18}$/;
async function authenticate(req: Request) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || "");
  if (!match) return undefined;
  const tokenHash = createHash("sha256").update(match[1]).digest("hex");
  const [credential] = await db.query(
    "SELECT c.id,c.account_id FROM mcp_credentials c JOIN accounts a ON a.id=c.account_id WHERE c.token_hash=$1 AND c.state='Active' AND a.status='Active' AND a.verified_at IS NOT NULL",
    [tokenHash],
  );
  return credential
    ? { credential, auth: { credentialId: String(credential.id), tokenHash } }
    : undefined;
}
@Controller()
class McpController {
  @Get("health") async health() {
    if (stopping) throw new ServiceUnavailableException();
    return trackOperation(async () => {
      await db.query("SELECT 1");
      return { ready: true };
    });
  }
  @Put("mcp/uploads/:uploadId/files/:fileId") async transfer(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (stopping) return res.sendStatus(503);
    await trackOperation(
      () => this.transferFile(req, res),
      (complete) => complete,
    );
  }
  private async transferFile(req: Request, res: Response): Promise<boolean> {
    const identity = await authenticate(req);
    if (!identity) {
      res.status(401).send("Unauthorized");
      return true;
    }
    const { uploadId, fileId } = req.params;
    if (
      typeof uploadId !== "string" ||
      typeof fileId !== "string" ||
      !identifier.test(uploadId) ||
      !identifier.test(fileId)
    ) {
      res.status(400).send("invalid");
      return true;
    }
    let fileInstalled = false;
    let cleanupFailed = false;
    try {
      const slot = await getUploadSlot(db, identity.auth, uploadId, fileId);
      await writeQuarantineFile(
        quarantineRoot!,
        uploadId,
        fileId,
        slot.size,
        slot.sha256,
        req,
        () => {
          cleanupFailed = true;
        },
      );
      fileInstalled = true;
      await markUploadSlotReady(db, identity.auth, uploadId, fileId);
      const audited = await observeActivity(
        db,
        identity.credential.account_id,
        "mcp",
        "upload_transfer",
        "success",
        identity.credential.id,
        { type: "upload", id: uploadId },
      );
      res.status(204).send();
      return audited;
    } catch (error) {
      const audited = await observeActivity(
        db,
        identity.credential.account_id,
        "mcp",
        "upload_transfer",
        "failed",
        identity.credential.id,
      );
      if (error instanceof UploadError)
        res
          .status(
            error.code === "forbidden"
              ? 403
              : error.code === "not_found"
                ? 404
                : 409,
          )
          .send(error.code);
      else res.status(400).send("Transfer failed");
      // Once bytes are installed, a failed slot update is an incomplete transfer.
      return (
        audited &&
        !fileInstalled &&
        !cleanupFailed &&
        (error instanceof UploadError || error instanceof UploadContentError)
      );
    }
  }
  @All("mcp") async handle(@Req() req: Request, @Res() res: Response) {
    if (stopping) return res.sendStatus(503);
    const identity = await trackOperation(() => authenticate(req));
    if (!identity) return res.status(401).send("Unauthorized");
    if (stopping) return res.sendStatus(503);
    if (res.destroyed) return;
    const { credential } = identity;
    const hash = identity.auth.tokenHash;
    const observe = (
      action: Parameters<typeof observeActivity>[3],
      outcome: Parameters<typeof observeActivity>[4],
    ) =>
      observeActivity(
        db,
        credential.account_id,
        "mcp",
        action,
        outcome,
        credential.id,
      );
    const server = new McpServer({ name: "codomain", version: "1.0.0" });
    const registerTool = <Input extends z.ZodRawShape>(
      name: string,
      config: { description: string; inputSchema: Input },
      callback: (
        input: z.output<z.ZodObject<Input>>,
      ) => Promise<CallToolResult>,
    ) =>
      server.registerTool<z.ZodRawShape, z.ZodObject<Input>>(
        name,
        { ...config, inputSchema: z.object(config.inputSchema) },
        async (input) => {
          if (stopping)
            return {
              isError: true,
              content: [{ type: "text", text: "Service Unavailable" }],
            };
          return trackOperation(() => callback(input));
        },
      );
    registerTool(
      "domain_change",
      {
        description: "Deactivate or remove an owned domain",
        inputSchema: {
          domain_id: z.string().regex(/^[1-9][0-9]{0,18}$/),
          state: z.enum(["Inactive", "Removed"]),
        },
      },
      async ({ domain_id, state }) => {
        try {
          await changeDomainStatus(db, auth, domain_id, state);
          return {
            content: [{ type: "text" as const, text: "Domain updated" }],
          };
        } catch (error) {
          await observe(
            "domain_change",
            error instanceof SubdomainError ? "denied" : "failed",
          );
          if (!(error instanceof SubdomainError)) throw error;
          return {
            isError: true,
            content: [{ type: "text" as const, text: "Domain unavailable" }],
          };
        }
      },
    );
    registerTool(
      "site_read",
      {
        description: "Read a site owned by the authenticated account",
        inputSchema: { site_id: z.string().regex(/^[1-9][0-9]{0,18}$/) },
      },
      async ({ site_id }) => {
        const [site] = await db.query(
          "SELECT s.id,s.name FROM sites s JOIN accounts a ON a.id=s.account_id JOIN mcp_credentials c ON c.account_id=a.id WHERE s.id::text=$1 AND c.id=$2 AND c.token_hash=$3 AND c.state='Active' AND a.status='Active' AND a.verified_at IS NOT NULL",
          [site_id, credential.id, hash],
        );
        await observeActivity(
          db,
          credential.account_id,
          "mcp",
          "site_read",
          site ? "success" : "denied",
          credential.id,
          site ? { type: "site", id: String(site.id) } : undefined,
        );
        return site
          ? { content: [{ type: "text", text: JSON.stringify(site) }] }
          : {
              isError: true,
              content: [{ type: "text", text: "Site unavailable" }],
            };
      },
    );
    const auth = {
      kind: "mcp" as const,
      credentialId: String(credential.id),
      tokenHash: hash,
    };
    const runPublication = async (
      action: Parameters<typeof observeActivity>[3],
      operation: () => Promise<unknown>,
      verifiedSite?: string,
    ) => {
      try {
        const result = await operation();
        if (result && typeof result === "object" && "failure" in result) {
          return {
            isError: true,
            content: [{ type: "text" as const, text: String(result.failure) }],
          };
        }
        if (action === "version_list" && verifiedSite)
          await observeActivity(
            db,
            credential.account_id,
            "mcp",
            action,
            "success",
            credential.id,
            { type: "site", id: verifiedSite },
          );
        return {
          content: [{ type: "text" as const, text: JSON.stringify(result) }],
        };
      } catch (error) {
        if (!(error instanceof PublicationError)) throw error;
        await observe(action, "denied");
        return {
          isError: true,
          content: [{ type: "text" as const, text: error.code }],
        };
      }
    };
    registerTool(
      "version_list",
      {
        description:
          "List retained site versions and originating upload operations",
        inputSchema: { site_id: z.string().regex(identifier) },
      },
      async ({ site_id }) =>
        runPublication(
          "version_list",
          () => listVersions(db, auth, site_id),
          site_id,
        ),
    );
    registerTool(
      "version_remove",
      {
        description: "Remove an eligible site version",
        inputSchema: {
          site_id: z.string().regex(identifier),
          version_id: z.string().regex(identifier),
        },
      },
      async ({ site_id, version_id }) =>
        runPublication("version_remove", () =>
          removeVersion(db, auth, site_id, version_id),
        ),
    );
    registerTool(
      "publication_request",
      {
        description: "Request owner approval to publish a sealed artifact",
        inputSchema: {
          site_id: z.string(),
          operation_id: z.string(),
          request_key: z.string(),
          action: z.enum(["Publish", "Rollback"]).default("Publish"),
          target_version_id: z.string().optional(),
        },
      },
      async ({
        site_id,
        operation_id,
        request_key,
        action,
        target_version_id,
      }) =>
        runPublication("publication_request", async () => {
          const result = await requestPublication(
            db,
            identity.auth,
            site_id,
            operation_id,
            request_key,
            action,
            target_version_id,
          );
          return {
            approvalId: result.id,
            dashboardUrl: `${publicOrigin.origin}/approvals/${result.id}`,
          };
        }),
    );
    registerTool(
      "publication_apply",
      {
        description: "Apply a matching owner-approved publication",
        inputSchema: {
          approval_id: z.string(),
          site_id: z.string(),
          operation_id: z.string(),
          action: z.enum(["Publish", "Rollback"]).default("Publish"),
          target_version_id: z.string().optional(),
        },
      },
      async ({
        approval_id,
        site_id,
        operation_id,
        action,
        target_version_id,
      }) =>
        runPublication("publication_apply", () =>
          applyPublication(
            db,
            identity.auth,
            approval_id,
            site_id,
            operation_id,
            action,
            target_version_id,
          ),
        ),
    );
    const runSubdomain = async (
      action: Parameters<typeof observeActivity>[3],
      operation: () => Promise<unknown>,
    ) => {
      try {
        const result = await operation();
        if (action !== "subdomain_allocate") await observe(action, "success");
        return {
          content: [{ type: "text" as const, text: JSON.stringify(result) }],
        };
      } catch (error) {
        if (!(error instanceof SubdomainError)) throw error;
        await observe(action, "denied");
        return {
          isError: true,
          content: [{ type: "text" as const, text: error.code }],
        };
      }
    };
    registerTool(
      "subdomain_check",
      {
        description: "Check availability of a platform subdomain name",
        inputSchema: { label: z.string() },
      },
      async ({ label }) =>
        runSubdomain("subdomain_check", () =>
          checkSubdomainAvailability(db, auth, label).then((result) => ({
            ...result,
            advisory_allowance: settings.value,
          })),
        ),
    );
    registerTool(
      "subdomain_suggest",
      {
        description: "Generate an available platform subdomain suggestion",
        inputSchema: {},
      },
      async () =>
        runSubdomain("subdomain_suggest", () => suggestSubdomain(db, auth)),
    );
    registerTool(
      "subdomain_allocate",
      {
        description:
          "Allocate a platform subdomain to an owned site, or create its first site",
        inputSchema: {
          label: z.string(),
          site_id: z
            .string()
            .regex(/^[1-9][0-9]{0,18}$/)
            .optional(),
        },
      },
      async ({ label, site_id }) =>
        runSubdomain("subdomain_allocate", () =>
          allocateSubdomain(db, auth, label, site_id),
        ),
    );
    const runCustomDomain = async (operation: () => Promise<unknown>) => {
      try {
        return {
          content: [
            { type: "text" as const, text: JSON.stringify(await operation()) },
          ],
        };
      } catch (error) {
        if (!(error instanceof SubdomainError)) throw error;
        return {
          isError: true,
          content: [{ type: "text" as const, text: error.code }],
        };
      }
    };
    registerTool(
      "custom_domain_request",
      {
        description: "Request connection of an owned hostname",
        inputSchema: {
          site_id: z.string(),
          hostname: z.string(),
          source: z.enum(["custom_domain", "custom_subdomain"]),
          wildcard_routing: z.boolean(),
        },
      },
      async ({ site_id, hostname, source, wildcard_routing }) =>
        runCustomDomain(() =>
          createCustomDomainRequest(db, auth, {
            siteId: site_id,
            hostname,
            source,
            wildcardRouting: wildcard_routing,
          }),
        ),
    );
    registerTool(
      "custom_domain_verify",
      {
        description: "Verify DNS ownership for a hostname request",
        inputSchema: { request_id: z.string() },
      },
      async ({ request_id }) =>
        runCustomDomain(() => verifyCustomDomainRequest(db, auth, request_id)),
    );
    registerTool(
      "domain_purchase_quote",
      {
        description: "Obtain a one-year purchase quote",
        inputSchema: { site_id: z.string(), hostname: z.string() },
      },
      async ({ site_id, hostname }) =>
        runCustomDomain(() => quotePurchase(db, auth, site_id, hostname)),
    );
    registerTool(
      "domain_purchase_confirm",
      {
        description: "Confirm the quoted one-year purchase and registrant",
        inputSchema: {
          quote_id: z.string(),
          request_key: z.string(),
          confirmed: z.literal(true),
          registrant: z.object({
            name: z.string(),
            email: z.string(),
            phone: z.string(),
            street: z.string(),
            city: z.string(),
            state: z.string(),
            postalCode: z.string(),
            countryCode: z.string(),
          }),
        },
      },
      async ({ quote_id, request_key, confirmed, registrant }) =>
        runCustomDomain(() =>
          confirmPurchase(db, auth, {
            quoteId: quote_id,
            requestKey: request_key,
            confirmed,
            registrant,
          }),
        ),
    );
    registerTool(
      "domain_purchase_status",
      {
        description: "Read a purchase status",
        inputSchema: { purchase_id: z.string() },
      },
      async ({ purchase_id }) =>
        runCustomDomain(() => purchaseStatus(db, auth, purchase_id)),
    );
    const runUpload = async (
      action: Parameters<typeof observeActivity>[3],
      operation: () => Promise<unknown>,
    ) => {
      try {
        return {
          content: [
            { type: "text" as const, text: JSON.stringify(await operation()) },
          ],
        };
      } catch (error) {
        if (!(error instanceof UploadError)) throw error;
        await observe(action, "denied");
        return {
          isError: true,
          content: [{ type: "text" as const, text: error.code }],
        };
      }
    };
    registerTool(
      "upload_start",
      {
        description:
          "Start or resume an upload with a manifest. PUT each file to its URL with the same bearer credential, then call upload_finalize.",
        inputSchema: {
          site_id: z.string().regex(identifier),
          request_key: z.string(),
          files: z.array(
            z.object({
              path: z.string(),
              size: z.number().int().nonnegative().safe(),
              sha256: z.string(),
            }),
          ),
        },
      },
      async ({ site_id, request_key, files }) =>
        runUpload("upload_start", async () => {
          const result = await startUpload(db, identity.auth, {
            siteId: site_id,
            requestKey: request_key,
            files,
          });
          return {
            ...result,
            files: result.files.map((file) => ({
              ...file,
              url: new URL(
                `/mcp/uploads/${result.uploadId}/files/${file.fileId}`,
                publicOrigin,
              ).href,
            })),
          };
        }),
    );
    registerTool(
      "upload_finalize",
      {
        description: "Finalize an upload after all file transfers complete.",
        inputSchema: { upload_id: z.string().regex(identifier) },
      },
      async ({ upload_id }) =>
        runUpload("upload_finalize", () =>
          finalizeUpload(db, identity.auth, upload_id),
        ),
    );
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    const initialization =
      req.method === "POST"
        ? InitializeRequestSchema.safeParse(req.body)
        : undefined;
    const send = transport.send.bind(transport);
    transport.send = async (message, options) => {
      if (
        !stopping &&
        initialization?.success &&
        "result" in message &&
        message.id === req.body.id &&
        (typeof req.body.id === "string" || typeof req.body.id === "number")
      ) {
        await trackOperation(() => observe("connection", "success"));
      }
      return send(message, options);
    };
    const connected = server.connect(transport);
    let closing: Promise<void> | undefined;
    const connection = {
      standalone: req.method === "GET",
      close(): Promise<void> {
        // A response can close while connect is still attaching its transport.
        closing ??= Promise.allSettled([connected])
          .then(() => server.close())
          .catch(() => {
            serverCloseFailed = true;
            console.error("MCP server close failed");
            res.destroy();
          })
          .finally(() => {
            mcpConnections.delete(connection);
          });
        return closing;
      },
    };
    mcpConnections.add(connection);
    res.once("close", connection.close);
    try {
      await connected;
    } catch (error) {
      void connection.close();
      throw error;
    }
    if (res.destroyed) return connection.close();
    if (stopping) return res.sendStatus(503);
    await transport.handleRequest(req, res, req.body);
  }
}
@Module({ controllers: [McpController] })
class McpModule {}

async function closeDependency(name: string, close: () => Promise<unknown>) {
  try {
    await close();
  } catch {
    console.error(`MCP ${name} close failed`);
    process.exitCode = 1;
  }
}
async function main() {
  await db.initialize();
  await settings.start();
  const app = await NestFactory.create(McpModule, { bodyParser: false });
  const json = require("express").json({ limit: "2mb" });
  app.use((req: Request, res: Response, next: () => void) => {
    if (stopping) return res.sendStatus(503);
    if (req.path === "/mcp") return json(req, res, next);
    next();
  });
  const shutdown = new Promise<void>((resolve) => {
    process.on("SIGTERM", () => {
      stopping = true;
      resolve();
    });
  });
  await app.listen(
    Number(process.env.MCP_PORT || 3001),
    process.env.MCP_LISTEN_HOST || "0.0.0.0",
  );
  await shutdown;
  // SDK dispatch can outlive the HTTP response. Admission is closed before
  // taking this snapshot, and every admitted operation owns its dependencies.
  const completed = await Promise.all(activeOperations);
  if (completed.includes(false)) {
    console.error("An MCP operation failed during shutdown");
    process.exitCode = 1;
  }
  // Finish connected responses normally; standalone streams have no final reply.
  await Promise.all(
    [...mcpConnections]
      .filter((connection) => connection.standalone)
      .map((connection) => connection.close()),
  );
  await closeDependency("HTTP listener", () => app.close());
  await Promise.all(
    [...mcpConnections].map((connection) => connection.close()),
  );
  if (serverCloseFailed) process.exitCode = 1;
  await closeDependency("settings", () => settings.close());
  await closeDependency("database", () => db.destroy());
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
