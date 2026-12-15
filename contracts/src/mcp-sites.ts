import { z } from "zod";
import { createSiteSchema, siteRequestKeySchema } from "./sites.ts";

const operationId = z.strictObject({ operationId: z.uuid() });
export const mcpOperationsRoute = "account/mcp-operations";
export const mcpOperationHistorySchema = z.array(
  z.strictObject({
    operationId: z.uuid(),
    tool: z.string(),
    status: z.enum(["pending", "running", "completed", "failed", "cancelled"]),
    progress: z.int().min(0).max(100),
    updatedAt: z.iso.datetime(),
  }),
);
const mutation = z.strictObject({
  siteId: z.uuid(),
  idempotencyKey: siteRequestKeySchema,
});
export const mcpSiteTools = {
  sites_list: {
    description:
      "List your sites, optionally finding a site by its exact name.",
    input: z.strictObject({
      name: z.string().trim().min(1).max(200).optional(),
    }),
  },
  site_create: {
    description:
      "Create an offline site at an explicitly selected platform subdomain.",
    input: createSiteSchema.extend({ idempotencyKey: siteRequestKeySchema }),
  },
  site_rename: {
    description: "Change the platform subdomain of an owned site.",
    input: mutation.extend({ label: z.string().max(128) }),
  },
  site_trash: {
    description:
      "Move an owned site to trash. Restore it from the Dashboard before the deadline.",
    input: mutation,
  },
  operation_status: {
    description:
      "Read the status, progress and outcome of an operation created using this credential.",
    input: operationId,
  },
  operation_cancel: {
    description: "Cancel a queued operation if it still supports cancellation.",
    input: operationId,
  },
} as const;
