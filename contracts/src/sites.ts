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
export const siteVersionsRoute = "sites/:siteId/versions";
export const siteIndexingRoute = "sites/:siteId/indexing";
export const usageReportRoute = "account/usage";
export const usageReportQuerySchema = z
  .strictObject({
    siteId: z.uuid().optional(),
    period: z.enum(["hour", "day", "month"]),
    from: z.iso.datetime(),
    until: z.iso.datetime(),
    surface: z.enum(["live", "draft", "preview"]).optional(),
  })
  .refine(({ from, until }) => Date.parse(from) < Date.parse(until), {
    path: ["until"],
    message: "The end must follow the start.",
  });
export type UsageReportQuery = z.infer<typeof usageReportQuerySchema>;
const usageTotalsSchema = z.strictObject({
  requests: z.string().regex(/^\d+$/),
  pageViews: z.string().regex(/^\d+$/),
  confirmedBytes: z.string().regex(/^\d+$/),
});
export const usageReportSchema = z.strictObject({
  refreshedAt: z.iso.datetime().nullable(),
  totals: usageTotalsSchema,
  buckets: z.array(
    usageTotalsSchema.extend({
      start: z.iso.datetime(),
      surface: usageReportQuerySchema.shape.surface.unwrap(),
    }),
  ),
  trafficNotices: z.array(
    z.strictObject({
      scope: z.enum(["site", "pool"]),
      siteId: z.uuid().nullable(),
      threshold: z.literal([80, 90, 100]),
      month: z.string().regex(/^\d{4}-\d{2}$/),
      usedBytes: usageTotalsSchema.shape.confirmedBytes,
      limitBytes: usageTotalsSchema.shape.confirmedBytes,
      occurredAt: z.iso.datetime(),
    }),
  ),
});
export const siteIndexingSchema = z.strictObject({ enabled: z.boolean() });
export const siteIndexingResultSchema = z.union([
  siteIndexingSchema,
  z.strictObject({ status: z.literal("not-found") }),
]);
export const siteDraftResetRoute = "sites/:siteId/draft-reset";
export const versionLifecycleSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("trash"),
    versionId: z.uuid(),
    confirmed: z.literal(true),
  }),
  z.strictObject({ action: z.literal("restore"), versionId: z.uuid() }),
  z.strictObject({ action: z.literal("preview"), versionId: z.uuid() }),
  z.strictObject({
    action: z.literal("purge"),
    versionIds: z
      .array(z.uuid())
      .min(1)
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length),
    confirmed: z.literal(true),
  }),
]);
export const versionLifecycleResultSchema = z.union([
  z.strictObject({
    status: z.enum([
      "trashed",
      "restored",
      "purged",
      "not-found",
      "not-in-trash",
      "live-version",
      "version-limit",
    ]),
  }),
  z.strictObject({ status: z.literal("preview-ready"), previewUrl: z.url() }),
]);
export const siteVersionsSchema = z.array(
  z.strictObject({
    id: z.uuid(),
    number: z.int().positive(),
    description: z.string(),
    createdAt: z.iso.datetime(),
    live: z.boolean(),
    trashExpiresAt: z.iso.datetime().nullable(),
  }),
);
export const draftResetSchema = z.strictObject({
  draftId: z.uuid(),
  revision: z.int().nonnegative(),
  target: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.enum(["latest", "live", "empty"]) }),
    z.strictObject({ kind: z.literal("version"), versionId: z.uuid() }),
  ]),
  decision: z
    .discriminatedUnion("action", [
      z.strictObject({ action: z.enum(["discard", "cancel"]) }),
      z.strictObject({
        action: z.literal("save"),
        description: z.string().trim().min(1).max(500),
      }),
    ])
    .optional(),
});
export const draftResetResultSchema = z.strictObject({
  status: z.enum([
    "reset",
    "stale",
    "busy",
    "cancelled",
    "target-not-found",
    "decision-required",
    "missing-index",
    "invalid-sitemap",
    "version-limit",
    "target-would-be-evicted",
    "not-found",
  ]),
  draftId: z.uuid().optional(),
});
export type VersionLifecycle = z.infer<typeof versionLifecycleSchema>;
export type DraftReset = z.infer<typeof draftResetSchema>;
export const sitePublicationRoute = "sites/:siteId/publication";
export const publicationSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("publish"),
    versionId: z.uuid(),
    replacement: draftResetSchema.omit({ target: true }).optional(),
  }),
  z.strictObject({ kind: z.literal("unpublish") }),
]);
export const publicationResultSchema = z.union([
  z.strictObject({
    status: z.literal("published"),
    versionId: z.uuid(),
    replacement: draftResetResultSchema.optional(),
  }),
  z.strictObject({ status: z.enum(["unpublished", "unavailable"]) }),
  draftResetResultSchema,
]);
export type Publication = z.infer<typeof publicationSchema>;
export type SiteVersionList = z.infer<typeof siteVersionsSchema>;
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
const byteCountSchema = z.string().regex(/^\d+$/);
export const storageUseRoute = "account/storage";
export const storageUseSchema = z.strictObject({
  usedBytes: byteCountSchema,
  availableBytes: byteCountSchema,
  totalBytes: byteCountSchema,
});
export const siteCatalogSchema = z.array(
  z.strictObject({
    id: z.uuid(),
    name: z.string(),
    state: z.enum(["online", "offline", "trash", "purging"]),
    label: z.string(),
    hostname: z.hostname(),
    trashExpiresAt: z.iso.datetime().nullable(),
    liveVersion: z.int().positive().nullable(),
    previewVersion: z.int().positive().nullable(),
    traffic: z
      .strictObject({
        month: z.string().regex(/^\d{4}-\d{2}$/),
        usedBytes: byteCountSchema,
        limitBytes: byteCountSchema.nullable(),
      })
      .nullable(),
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
