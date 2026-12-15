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
export const siteLifecycleRoute = "sites/lifecycle";
export const siteLifecycleSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("rename"),
    siteId: z.uuid(),
    label: z.string().max(128),
  }),
  z.strictObject({ action: z.literal("trash"), siteId: z.uuid() }),
  z.strictObject({ action: z.literal("restore"), siteId: z.uuid() }),
  z.strictObject({
    action: z.literal("purge"),
    siteId: z.uuid(),
    confirmation: z.string().max(32),
  }),
]);
export const siteLifecycleResultSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.enum(["changed", "unchanged", "restored"]),
    label: z.string(),
    hostname: z.hostname(),
  }),
  z.strictObject({ status: z.literal("trashed"), expiresAt: z.iso.datetime() }),
  z.strictObject({
    status: z.literal("address-unavailable"),
    suggestions: z.array(z.string()).length(5),
  }),
  z.strictObject({
    status: z.literal("change-limit"),
    limit: z.int().nonnegative(),
  }),
  z.strictObject({
    status: z.literal("capacity"),
    limit: z.int().nonnegative(),
    inUse: z.int().nonnegative(),
  }),
  z.strictObject({
    status: z.enum([
      "invalid-address",
      "not-found",
      "not-restorable",
      "confirmation-mismatch",
      "deletion-pending",
    ]),
  }),
]);
export const siteCatalogSchema = z.array(
  z.strictObject({
    id: z.uuid(),
    name: z.string(),
    state: z.enum(["online", "offline", "trash", "purging"]),
    label: z.string(),
    hostname: z.hostname(),
    trashExpiresAt: z.iso.datetime().nullable(),
  }),
);
export type SiteCatalogEntry = z.infer<typeof siteCatalogSchema>[number];
export type SiteLifecycleRequest = z.infer<typeof siteLifecycleSchema>;
export type SiteLifecycleResult = z.infer<typeof siteLifecycleResultSchema>;

export const siteDraftLeaseRoute = "sites/:siteId/draft-lease";
export const siteDraftLeaseSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("read"),
    draftId: z.uuid(),
    revision: z.int().nonnegative(),
    lease: z
      .strictObject({
        id: z.uuid(),
        expiresAt: z.iso.datetime(),
        processingUntil: z.iso.datetime().optional(),
        released: z.boolean(),
      })
      .nullable(),
  }),
  z.strictObject({ status: z.literal("not-found") }),
]);
export const releaseDraftLeaseSchema = z.strictObject({
  leaseId: z.uuid(),
  processing: z.enum(["cancel", "finish"]),
});
export const releaseDraftLeaseResultSchema = z.strictObject({
  status: z.enum(["released", "finishing", "stale", "not-found"]),
});
export type SiteDraftLease = Extract<
  z.infer<typeof siteDraftLeaseSchema>,
  { status: "read" }
>["lease"];
export type DraftLeaseRelease = z.infer<typeof releaseDraftLeaseSchema>;
