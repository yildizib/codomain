import { createHash } from "node:crypto";
import {
  mcpCredentialResultSchema,
  type McpCredentialCommand,
} from "@codomain/contracts/mcp-credentials";
import { PostgresMcpCredentials } from "@codomain/identity/composition";
import { invalidateTokenDraftLeases } from "@codomain/content/composition";
import {
  createLocalDataSource,
  mcpSecurityProtectionPending,
  recordMcpSecurityChange,
  runSiteMutation,
} from "@codomain/operations/composition";

export function createMcpCredentialManagement(
  database: ReturnType<typeof createLocalDataSource>,
  endpoint?: string,
) {
  return {
    async list(accountId: string) {
      const manager = database.manager;
      const credentials = await new PostgresMcpCredentials(manager).list(
        accountId,
      );
      const pending = await mcpSecurityProtectionPending(manager, accountId);
      return credentials.map((credential) => ({
        ...credential,
        protectionPending: pending.has(credential.id),
      }));
    },
    async change(
      accountId: string,
      key: string,
      command: McpCredentialCommand,
    ) {
      let disclosed: string | undefined;
      const fingerprint = createHash("sha256")
        .update(JSON.stringify(["mcp-credential", command]))
        .digest("hex");
      const result = await runSiteMutation<
        ReturnType<typeof mcpCredentialResultSchema.parse>
      >(
        database,
        accountId,
        key,
        fingerprint,
        async (manager) => {
          const credentials = new PostgresMcpCredentials(manager);
          if (command.action !== "issue")
            return credentials.change(
              accountId,
              command,
              async (transaction, change) => {
                if (change.state !== "active")
                  await invalidateTokenDraftLeases(transaction, change.tokenId);
                await recordMcpSecurityChange(transaction, change);
              },
            );
          const issued = await credentials.issue(
            accountId,
            command.name,
            command.days,
          );
          if (issued.status !== "issued") return issued;
          disclosed = issued.secret;
          return { status: "issued" as const, credential: issued.credential };
        },
        (value) => {
          const result = mcpCredentialResultSchema.parse(value);
          return result.status === "issued"
            ? { status: "issued", credential: result.credential }
            : result;
        },
      );
      if (
        result.status === "result" &&
        result.result.status === "issued" &&
        disclosed
      ) {
        return {
          status: "result" as const,
          result: {
            ...result.result,
            secret: disclosed,
            ...(endpoint === undefined ? {} : { endpoint }),
          },
        };
      }
      return result;
    },
  };
}
