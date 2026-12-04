import "reflect-metadata";
import { All, Controller, Get, Module, Req, Res } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Request, Response } from "express";
import { createHash } from "crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { InitializeRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { database } from "./database";
import {
  allocateSubdomain,
  checkSubdomainAvailability,
  suggestSubdomain,
  SubdomainError,
} from "./subdomains";

const db = database();
@Controller()
class McpController {
  @Get("health") async health() {
    await db.query("SELECT 1");
    return { ready: true };
  }
  @All("mcp") async handle(@Req() req: Request, @Res() res: Response) {
    const match = /^Bearer ([a-f0-9]{64})$/.exec(
      req.headers.authorization || "",
    );
    if (!match) return res.status(401).send("Unauthorized");
    const hash = createHash("sha256").update(match[1]).digest("hex");
    const [credential] = await db.query(
      "SELECT c.id,c.account_id FROM mcp_credentials c JOIN accounts a ON a.id=c.account_id WHERE c.token_hash=$1 AND c.state='Active' AND a.status='Active' AND a.verified_at IS NOT NULL",
      [hash],
    );
    if (!credential) return res.status(401).send("Unauthorized");
    const server = new McpServer({ name: "codomain", version: "1.0.0" });
    server.registerTool(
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
        await db.query(
          "INSERT INTO mcp_activity(account_id,credential_id,action,resource,outcome) VALUES ($1,$2,'site_read',$3,$4)",
          [
            credential.account_id,
            credential.id,
            site_id,
            site ? "success" : "denied",
          ],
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
    const runSubdomain = async (operation: () => Promise<unknown>) => {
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
    server.registerTool(
      "subdomain_check",
      {
        description: "Check availability of a platform subdomain name",
        inputSchema: { label: z.string() },
      },
      async ({ label }) =>
        runSubdomain(() => checkSubdomainAvailability(db, auth, label)),
    );
    server.registerTool(
      "subdomain_suggest",
      {
        description: "Generate an available platform subdomain suggestion",
        inputSchema: {},
      },
      async () => runSubdomain(() => suggestSubdomain(db, auth)),
    );
    server.registerTool(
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
        runSubdomain(() => allocateSubdomain(db, auth, label, site_id)),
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
        initialization?.success &&
        "result" in message &&
        message.id === req.body.id &&
        (typeof req.body.id === "string" || typeof req.body.id === "number")
      ) {
        await db.query(
          "INSERT INTO mcp_activity(account_id,credential_id,action,outcome) VALUES ($1,$2,'connection','success')",
          [credential.account_id, credential.id],
        );
      }
      return send(message, options);
    };
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }
}
@Module({ controllers: [McpController] })
class McpModule {}
async function main() {
  await db.initialize();
  const app = await NestFactory.create(McpModule);
  await app.listen(
    Number(process.env.MCP_PORT || 3001),
    process.env.MCP_LISTEN_HOST || "0.0.0.0",
  );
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
