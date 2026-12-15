import { createHash } from "node:crypto";
import type { z } from "zod";
import { mcpSiteTools } from "@codomain/contracts/mcp-sites";
import { createEmptySiteDraft } from "@codomain/content/composition";
import { lockActiveMcpCredential } from "@codomain/identity/composition";
import {
  createLocalDataSource,
  PostgresMcpOperations,
  recordSiteActivity,
  recordSiteCreation,
  type McpOperationActor,
} from "@codomain/operations/composition";
import {
  createSiteCommands,
  listOwnedSites,
  readPlatformAddresses,
} from "@codomain/sites/composition";
import {
  lockSiteCapacity,
  readSiteAddressChangeLimit,
  type RedisMcpAdmission,
} from "@codomain/usage/composition";

export class McpRateLimited extends Error {
  constructor(
    readonly retryAfter: number,
    readonly remaining: number,
  ) {
    super("MCP request limit reached.");
  }
}

class McpActorIneligible extends Error {}

type Tools = typeof mcpSiteTools;
type ToolArgs<Name extends keyof Tools> = z.infer<Tools[Name]["input"]>;
type Mutation = {
  [Name in "site_create" | "site_rename" | "site_trash"]: {
    name: Name;
    args: ToolArgs<Name>;
  };
}["site_create" | "site_rename" | "site_trash"];
type Manager = ReturnType<typeof createLocalDataSource>["manager"];

export function createMcpSiteTools(
  database: ReturnType<typeof createLocalDataSource>,
  admission: Pick<RedisMcpAdmission, "creation">,
  addresses: ReturnType<typeof readPlatformAddresses>,
  notify: (accountId: string) => Promise<unknown>,
) {
  const store = new PostgresMcpOperations(database.manager);

  async function mutation(actor: McpOperationActor, command: Mutation) {
    const owner = { accountId: actor.accountId, channel: "mcp" } as const;
    const { idempotencyKey, ...input } = command.args;
    const fingerprint = createHash("sha256")
      .update(JSON.stringify([command.name, input]))
      .digest("hex");
    const authorize = (manager: Manager) =>
      lockActiveMcpCredential(manager, actor);
    try {
      const operation = await store.run<unknown>(
        actor,
        idempotencyKey,
        fingerprint,
        command.name,
        async (manager) => {
          const sites = createSiteCommands(
            manager,
            {
              lockCapacity: lockSiteCapacity,
              lockEligibleOwner: authorize,
              createDraft: createEmptySiteDraft,
              recordCreation: recordSiteCreation,
              recordActivity: recordSiteActivity,
              addressChangeLimit: readSiteAddressChangeLimit,
            },
            addresses,
          );
          if (command.name === "site_create") {
            const capacity = await admission.creation(actor.accountId);
            if (!capacity.allowed)
              throw new McpRateLimited(capacity.retryAfter, capacity.remaining);
            const { name, label, description } = command.args;
            const result = await sites.allocation.create(owner, {
              name,
              label,
              ...(description === undefined ? {} : { description }),
            });
            if (result.status === "owner-ineligible")
              throw new McpActorIneligible();
            return result.status === "created"
              ? { ...result, hostname: sites.hostname(result.label) }
              : result;
          }
          if (command.name === "site_rename") {
            const result = await sites.address.execute(
              owner,
              command.args.siteId,
              command.args.label,
            );
            if (result.status === "owner-ineligible")
              throw new McpActorIneligible();
            return "label" in result
              ? { ...result, hostname: sites.hostname(result.label) }
              : result;
          }
          const result = await sites.trash.change(
            owner,
            command.args.siteId,
            "trash",
          );
          if (result.status === "owner-ineligible")
            throw new McpActorIneligible();
          return result;
        },
        authorize,
      );
      if (operation.status !== "result") return operation;
      await notify(actor.accountId);
      const { operationId, result, ...progress } = operation.operation;
      return progress.status === "completed"
        ? { operationId, result }
        : operation.operation;
    } catch (error) {
      if (error instanceof McpActorIneligible)
        return { status: "not-found" } as const;
      throw error;
    }
  }

  return async (
    actor: McpOperationActor,
    name: string,
    input: unknown,
  ): Promise<Record<string, unknown>> => {
    switch (name) {
      case "sites_list": {
        const parsed = mcpSiteTools.sites_list.input.safeParse(input ?? {});
        if (!parsed.success) return { status: "invalid-input" };
        return database.transaction(async (manager) => {
          if (!(await lockActiveMcpCredential(manager, actor)))
            return { status: "not-found" };
          const owned = await listOwnedSites(
            manager,
            actor.accountId,
            parsed.data.name === undefined ? {} : { name: parsed.data.name },
          );
          return {
            sites: owned.map(({ id, label, name, state }) => ({
              siteId: id,
              name,
              state,
              hostname: `${label}.${addresses.suffix}`,
            })),
          };
        });
      }
      case "site_create": {
        const parsed = mcpSiteTools.site_create.input.safeParse(input);
        return parsed.success
          ? mutation(actor, { name, args: parsed.data })
          : { status: "invalid-input" };
      }
      case "site_rename": {
        const parsed = mcpSiteTools.site_rename.input.safeParse(input);
        return parsed.success
          ? mutation(actor, { name, args: parsed.data })
          : { status: "invalid-input" };
      }
      case "site_trash": {
        const parsed = mcpSiteTools.site_trash.input.safeParse(input);
        return parsed.success
          ? mutation(actor, { name, args: parsed.data })
          : { status: "invalid-input" };
      }
      case "operation_status": {
        const parsed = mcpSiteTools.operation_status.input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        return database.transaction(async (manager) => {
          if (!(await lockActiveMcpCredential(manager, actor)))
            return { status: "not-found" };
          return new PostgresMcpOperations(manager).read(
            actor,
            parsed.data.operationId,
          );
        });
      }
      case "operation_cancel": {
        const parsed = mcpSiteTools.operation_cancel.input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const result = await store.cancel(
          actor,
          parsed.data.operationId,
          (manager) => lockActiveMcpCredential(manager, actor),
        );
        if (result.status === "cancelled") await notify(actor.accountId);
        return result;
      }
      default:
        return { status: "not-found" };
    }
  };
}
