import { z } from "zod";

export const mcpCredentialsRoute = "account/mcp-credentials";
const name = z.string().trim().min(1).max(100);
const id = z.uuid();
export const mcpCredentialSchema = z.strictObject({
  id,
  name,
  state: z.enum(["active", "inactive", "expired", "revoked"]),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
});
export const mcpCredentialListSchema = z.array(
  mcpCredentialSchema.extend({
    protectionPending: z.boolean(),
  }),
);
export const mcpCredentialCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("issue"),
    name,
    days: z
      .union([
        z.literal(7),
        z.literal(30),
        z.literal(90),
        z.literal(365),
        z.null(),
      ])
      .default(90),
  }),
  z.strictObject({ action: z.literal("rename"), id, name }),
  z.strictObject({
    action: z.enum(["deactivate", "reactivate", "revoke"]),
    id,
  }),
]);
export const mcpCredentialResultSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("issued"),
    credential: mcpCredentialSchema,
    secret: z.string().optional(),
    endpoint: z.url({ protocol: /^https$/ }).optional(),
  }),
  z.strictObject({
    status: z.literal("changed"),
    credential: mcpCredentialSchema,
  }),
  z.strictObject({ status: z.literal("limit"), limit: z.int().nonnegative() }),
  z.strictObject({ status: z.enum(["not-found", "expired"]) }),
]);
export type McpCredentialCommand = z.infer<typeof mcpCredentialCommandSchema>;
