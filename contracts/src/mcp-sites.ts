import { z } from "zod";
import {
  createSiteSchema,
  draftResetSchema,
  siteRequestKeySchema,
  siteIndexingSchema,
  usageReportQuerySchema,
} from "./sites.ts";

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
export const queuedUploadSchema = z.strictObject({
  status: z.literal("queued"),
  siteId: z.uuid(),
  uploadId: z.uuid(),
});
const draftRevision = z.strictObject({
  draftId: z.uuid(),
  revision: z.int().min(0),
});
const draftLeaseGuard = draftRevision.extend({
  leaseId: z.uuid(),
  workSessionId: z.uuid(),
});
const draftLeaseToolInput = draftLeaseGuard.extend(mutation.shape);
const sitePath = z
  .string()
  .max(1024)
  .regex(/^\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]*$/)
  .refine((path) =>
    path.split("/").every((part) => part !== "." && part !== ".."),
  );
const redirectSource = z
  .string()
  .max(1024)
  .refine(
    (path) =>
      sitePath.safeParse(path.endsWith("*") ? path.slice(0, -1) : path).success,
  );
export const maximumRedirectRules = 100;
export const versionSettingsSchema = z
  .strictObject({
    spa: z.boolean().default(false),
    redirects: z
      .array(
        z.strictObject({
          from: redirectSource,
          to: sitePath,
          status: z.union([z.literal(301), z.literal(302)]),
          preserveQuery: z.boolean().default(false),
        }),
      )
      .max(maximumRedirectRules)
      .default([]),
    sitemapRoutes: z.array(sitePath).max(5000).default([]),
  })
  .refine(({ redirects }) => {
    const sources = new Set(redirects.map(({ from }) => from));
    const prefixes = redirects.filter(({ from }) => from.endsWith("*"));
    return (
      sources.size === redirects.length &&
      redirects.every(
        ({ to }) =>
          !sources.has(to) &&
          !prefixes.some(({ from }) => to.startsWith(from.slice(0, -1))),
      )
    );
  }, "Redirects must not form chains or loops.");

export const draftRoutingRoute = "sites/:siteId/draft-routing";
const routingRevision = z.strictObject({
  draftId: z.uuid(),
  revision: z.int().nonnegative(),
});
export const draftRoutingSchema = routingRevision.extend({
  settings: versionSettingsSchema,
});
export const draftRoutingResultSchema = z.union([
  routingRevision.extend({ status: z.enum(["saved", "unchanged"]) }),
  z.strictObject({
    status: z.enum(["stale", "busy", "not-found", "invalid-redirects"]),
  }),
]);
export type DraftRouting = z.infer<typeof draftRoutingSchema>;

export const mcpSiteTools = {
  activity_list: {
    description: "Read the latest private site activity for your account.",
    input: z.strictObject({}),
  },
  usage_report: {
    description:
      "Read account usage or choose an owned site. Filter by UTC bucket start (from inclusive, until exclusive), period and optional live, draft or preview surface.",
    input: usageReportQuerySchema,
  },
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
  draft_read: {
    description:
      "Read the current draft revision and lease status. Include your lease guard to renew it with this read.",
    input: z.strictObject({
      siteId: z.uuid(),
      guard: draftLeaseGuard.optional(),
    }),
  },
  draft_share: {
    description:
      "Return the current private draft link or issue a new one for an existing clean draft.",
    input: mutation,
  },
  draft_link_revoke: {
    description:
      "Permanently revoke the current private draft link without changing draft content.",
    input: mutation,
  },
  version_capture: {
    description:
      "Capture the current clean draft as an immutable version and return its private preview.",
    input: draftLeaseToolInput.extend({
      description: z.string().trim().min(1).max(500),
      settings: versionSettingsSchema.optional(),
    }),
  },
  draft_routing_set: {
    description:
      "Save versioned draft routing settings with the current editing lease. Duplicate, chained and looping redirects are invalid.",
    input: draftLeaseToolInput.extend({ settings: versionSettingsSchema }),
  },
  versions_list: {
    description:
      "List retained versions of an owned site for review or draft reset.",
    input: z.strictObject({ siteId: z.uuid() }),
  },
  version_publish: {
    description:
      "Publish a retained version or roll back to it. Keep the draft unless explicitly replacing it.",
    input: mutation.extend({
      versionId: z.uuid(),
      replacement: draftLeaseGuard
        .extend(draftResetSchema.pick({ decision: true }).shape)
        .optional(),
    }),
  },
  site_unpublish: {
    description:
      "Take an owned site offline while preserving its draft and retained versions.",
    input: mutation,
  },
  draft_publish: {
    description:
      "Capture and then publish the current clean draft. A failed publication preserves the completed capture.",
    input: draftLeaseToolInput.extend({
      description: z.string().trim().min(1).max(500),
      settings: versionSettingsSchema.optional(),
    }),
  },
  seo_report: {
    description:
      "Read the static technical SEO report for an owned retained version.",
    input: z.strictObject({
      siteId: z.uuid(),
      versionId: z.uuid(),
      baselineVersionId: z.uuid().optional(),
      language: z.enum(["en", "tr"]).default("en"),
    }),
  },
  site_indexing: {
    description: "Read site-wide live indexing for an owned site.",
    input: z.strictObject({ siteId: z.uuid() }),
  },
  site_indexing_set: {
    description:
      "Change live indexing for an owned site without changing its live selection.",
    input: mutation.extend(siteIndexingSchema.shape),
  },
  seo_analyze: {
    description:
      "Queue a new technical SEO analysis without changing the selected version.",
    input: mutation.extend({ versionId: z.uuid() }),
  },
  draft_reset: {
    description:
      "Reset a guarded draft to a retained version or empty content, with an explicit choice before replacing unversioned edits.",
    input: draftLeaseToolInput.extend(draftResetSchema.shape),
  },
  preview_link_revoke: {
    description: "Permanently revoke the preview link for an owned version.",
    input: mutation.extend({ versionId: z.uuid() }),
  },
  preview_link_issue: {
    description:
      "Get a valid private preview URL for an owned non-live retained version.",
    input: mutation.extend({ versionId: z.uuid() }),
  },
  draft_lease_acquire: {
    description:
      "Start a distinct work session and acquire the site's exclusive editing lease for the observed draft revision.",
    input: draftRevision.extend(mutation.shape),
  },
  draft_lease_heartbeat: {
    description: "Renew the editing lease while actively working.",
    input: draftLeaseToolInput,
  },
  draft_lease_release: {
    description: "Release your editing lease when work is complete.",
    input: draftLeaseToolInput,
  },
  upload_preflight: {
    description:
      "Validate a whole draft upload manifest, reserve storage, and return missing files. Does not modify the draft.",
    input: draftLeaseToolInput.extend({
      files: z.array(z.unknown()).max(1000),
    }),
  },
  upload_resume: {
    description:
      "List files that still need transfer for your upload ID. PUT their bytes to /mcp/upload/{siteId}/{uploadId}/{sha256} as application/octet-stream using the original bearer token.",
    input: z.strictObject({ siteId: z.uuid(), uploadId: z.uuid() }),
  },
  upload_commit: {
    description:
      "Explicitly submit a complete upload for verification and atomic draft commit.",
    input: mutation.extend({ uploadId: z.uuid() }),
  },
} as const;
