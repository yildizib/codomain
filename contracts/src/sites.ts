import { z } from "zod";

export const createSiteRoute = "sites";
export const siteRequestKeySchema = z.uuid();
export const createSiteHeaders = { requestKey: "Idempotency-Key" } as const;
export const createSiteSchema = z.strictObject({
  name: z.string().max(1024),
  label: z.string().max(128),
  description: z.string().max(1000).optional(),
});

export const createSiteResultSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("created"),
    siteId: z.uuid(),
    draftId: z.uuid(),
    hostname: z.hostname(),
  }),
  z.strictObject({
    status: z.literal("capacity"),
    limit: z.int().nonnegative(),
    inUse: z.int().nonnegative(),
  }),
  z.strictObject({
    status: z.literal("address-unavailable"),
    suggestions: z.array(z.string()).length(5),
  }),
  z.strictObject({
    status: z.enum([
      "name-unavailable",
      "invalid-name",
      "invalid-address",
      "invalid-description",
    ]),
  }),
]);
