import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { policyVersionsSchema } from "@codomain/contracts/account";
import {
  draftRoutingResultSchema,
  versionSettingsSchema,
  maximumRedirectRules,
  type DraftRouting,
} from "@codomain/contracts/mcp-sites";
import { seoQueueResultSchema, seoStatusView } from "@codomain/contracts/seo";
import {
  createSiteResultSchema,
  draftResetResultSchema,
  type DraftReset,
  type Publication,
  publicationResultSchema,
  releaseDraftLeaseResultSchema,
  type releaseDraftLeaseSchema,
  siteCatalogSchema,
  storageUseSchema,
  siteDraftLeaseSchema,
  siteLifecycleResultSchema,
  type siteLifecycleSchema,
  siteVersionsSchema,
  siteIndexingResultSchema,
  versionLifecycleResultSchema,
  type VersionLifecycle,
  type UsageReportQuery,
} from "@codomain/contracts/sites";
import { UnauthorizedException } from "@nestjs/common";
import type {
  NotificationInboxCommand,
  NotificationPreferenceChange,
} from "@codomain/contracts/notifications";
import type { MailTemplateInput } from "@codomain/contracts/mail-delivery";
import { readRetainedStorageUsage } from "@codomain/content/composition";
import {
  lastAnnouncementSignIn,
  listAnnouncementCandidates,
} from "@codomain/identity/composition";
import { hasMcpSiteActivity } from "@codomain/operations/composition";
import { readAnnouncementSiteCounts } from "@codomain/sites/composition";
import {
  currentTrafficQuota,
  readStorageLimits,
} from "@codomain/usage/composition";
import type {
  AnnouncementAudience,
  AnnouncementDraftCommand,
  AnnouncementManagement,
  AnnouncementSchedule,
  CustomerAnnouncementCommand,
} from "@codomain/contracts/announcements";
import {
  activateSmtpForSetup,
  communicationsPersistence,
  createAdminSmtpMail,
  verifyConfiguredSmtp,
  createAdminSmtpSettingsCipher,
  PostgresSmtpSettings,
  notificationUpdatesChannel,
  recordSupportStartedNotification,
  readNotificationInbox,
  readNotificationPreferences,
  readNotificationRetention,
  readMailDeliveryPolicy,
  readQuotaMailHistory,
  readMailSubmissionHistory,
  previewAccountLinkTemplate,
  submitConfiguredMailWithReceipt,
  trackMailSubmission,
  listAnnouncementDrafts,
  listAnnouncementVersions,
  saveAnnouncementDraft,
  previewAnnouncementAudience,
  scheduleAnnouncement,
  manageAnnouncement,
  dashboardAnnouncementRecipients,
  openAnnouncementCsv,
  readAnnouncementReport,
  listCustomerAnnouncements,
  updateCustomerAnnouncement,
  saveNotificationPreference,
  saveNotificationRetention,
  updateNotificationInbox,
} from "@codomain/communications/composition";
import {
  contentPersistence,
  createEmptySiteDraft,
  discardSiteDraftLease,
  listSnapshotPaths,
  PostgresDraftLeases,
  PrivateUploadFiles,
  readDraftLeaseSeconds,
  readContentLimit,
  readDraftSnapshot,
  readSiteDraft,
  readStaticSnapshot,
  resetSiteDraft,
  saveDraftRouting,
  verifySnapshotAvailability,
} from "@codomain/content/composition";
import {
  publishingPersistence,
  changeVersionLifecycle,
  changePublication,
  clearLiveSelection,
  issueVersionPreview,
  ensureDraftLink,
  listSiteVersions,
  readPublishingSite,
  readSiteVersionHeads,
  readVersionLimit,
  readSeoReport,
  readSeoVersion,
  resetDraftVersion,
  revokeDraftLink,
  rotatePrivateLinks,
  scheduleSeoReport,
  validateSnapshotSitemap,
} from "@codomain/publishing/composition";
import { createDraftDelivery } from "./draft-delivery.js";
import { applyOwnerDeletion } from "./owner-deletion.js";
import {
  createSiteCommands,
  readPlatformAddresses,
  PostgresSitePurge,
  listOwnedSites,
  readSiteLinkGenerations,
  lockOwnedActiveSite,
  lockDraftLinkSite,
  sitesPersistence,
  setOwnedSiteOnline,
  setSiteLiveIndexing,
} from "@codomain/sites/composition";
import {
  closeTraffic,
  confirmTraffic,
  lockSiteCapacity,
  lockStorageCapacity,
  readAuthorizedCustomerUsage,
  readSiteAddressChangeLimit,
  readSiteTrafficMonths,
  usagePersistence,
} from "@codomain/usage/composition";
import {
  AdminBootstrap,
  AdminAccess,
  AdminSetup,
  CustomerLogin,
  GoogleAccounts,
  GoogleSignIn,
  LoginChallenges,
  type LoginDetails,
  PanelAuthentication,
  PasswordIdentity,
} from "@codomain/identity";
import {
  createAccountLinkCipher,
  createLoginOtpCipher,
  GoogleOpenId,
  identityPersistence,
  lockVerifiedSiteOwner,
  readPanelSessionLimit,
  panelRevocationsChannel,
  loginOtpSecurity,
  PostgresLoginChallenges,
  PostgresAdminBootstrap,
  PostgresAdminAccess,
  lockActiveAdmin,
  PostgresAdminManagement,
  PostgresAdminSupport,
  PostgresAdminActionChallenges,
  passwordIdentitySecurity,
  PostgresPasswordAccounts,
  PostgresSignInActivity,
  readOwnerExportProfile,
  readIdentityRuntime,
  RedisAccountLinkLimiter,
  RedisAdminSessions,
  RedisGoogleRedirects,
  RedisLoginAdmissions,
  RedisPanelSessions,
  RedisPasswordAttempts,
  verifyPassword,
} from "@codomain/identity/composition";
import { readSupportDuration } from "./admin-support.js";
import { applyAdminAction, serializeAdminAction } from "./admin-actions.js";
import {
  readAdminRestoreStatus,
  requestAdminRestore,
} from "./admin-restore-apply.js";
import {
  findAdminRestorePreview,
  findMatchingAdminRestorePreview,
} from "./admin-restore-preview.js";
import { changeAdminSuspension } from "./admin-suspension.js";
import { changeAdminExportRestriction } from "./admin-export-restriction.js";
import { changeAdminLimit } from "./admin-limits.js";
import { readAdminAuditPage } from "./admin-audit-read.js";
import {
  listAdminCustomerPage,
  readAdminCustomerDetail,
} from "./admin-customers.js";
import { grantAdminTrafficTopUp } from "./admin-traffic-top-up.js";
import { changeMaintenance } from "./admin-maintenance.js";
import { readOperatorHealth } from "./operator-health.js";
import {
  changeMailDeliveryPolicy,
  resendQuotaMail,
} from "./admin-mail-delivery.js";
import {
  createLocalDataSource,
  activeMaintenance,
  mcpOperationUpdatesChannel,
  listOwnerExports,
  PrivateExportFiles,
  PostgresMcpOperations,
  readOwnerExportDownload,
  recordAdminAudit,
  requestOwnerExport,
  recordCriticalIntent,
  recordSuspensionChange,
  recordPendingVersionDeletions,
  recordAdministratorRecoveryCodeUse,
  workerDispatchHeartbeat,
  recordSiteCreation,
  recordSiteActivity,
  readSiteActivity,
  recordPendingSiteDeletion,
  runSiteMutation,
} from "@codomain/operations/composition";
import { Redis } from "ioredis";
import { concat, filter, fromEvent, map, of } from "rxjs";
import { z } from "zod";
import { createMcpCredentialManagement } from "./mcp-credentials.js";
import type {
  PanelEventsDependencies,
  PanelEventsSession,
} from "./panel-events.js";

const rate = z.strictObject({
  attempts: z.int().positive(),
  windowSeconds: z.int().positive(),
});
const linkRate = z.strictObject({ ip: rate, email: rate });
const limitsSchema = z.strictObject({
  register: z.strictObject({ ip: rate }),
  "verify-email": linkRate,
  "reset-password": linkRate,
});
const defaultIpLimit = { attempts: 10, windowSeconds: 3600 };
const defaultLinkLimits = {
  ip: defaultIpLimit,
  email: { attempts: 3, windowSeconds: 3600 },
};
const defaultLimits = {
  register: { ip: defaultIpLimit },
  "verify-email": defaultLinkLimits,
  "reset-password": defaultLinkLimits,
};
const activityChannel = "identity:sign-in-activity";

function revocationWatcher(subscriber: Redis) {
  const active = new Map<string, Set<AbortController>>();
  subscriber.on("message", (channel, key) => {
    if (channel !== panelRevocationsChannel) return;
    for (const controller of active.get(key) ?? []) controller.abort();
  });
  function closeAll() {
    for (const controllers of active.values()) {
      for (const controller of controllers) controller.abort();
    }
  }
  subscriber.on("close", closeAll);
  function watch(keys: string[], expiresAt: number) {
    const controller = new AbortController();
    if (subscriber.status !== "ready") controller.abort();
    const timer = setTimeout(
      () => controller.abort(),
      Math.max(0, expiresAt - Date.now()),
    );
    timer.unref();
    for (const key of keys) {
      const controllers = active.get(key) ?? new Set<AbortController>();
      controllers.add(controller);
      active.set(key, controllers);
    }
    function close() {
      clearTimeout(timer);
      for (const key of keys) {
        const controllers = active.get(key);
        controllers?.delete(controller);
        if (!controllers?.size) active.delete(key);
      }
    }
    controller.signal.addEventListener("abort", close, { once: true });
    if (controller.signal.aborted) close();
    return { revoked: controller.signal, close };
  }
  return { watch, closeAll };
}

export async function createAccountRuntime(env: NodeJS.ProcessEnv) {
  const announcementReaders = {
    listAnnouncementCandidates,
    lastAnnouncementSignIn,
    hasMcpSiteActivity,
    readAnnouncementSiteCounts,
    readRetainedStorageUsage,
    readStorageLimits,
    currentTrafficQuota,
  };
  const runtime = readIdentityRuntime(env);
  if (!runtime) return null;
  const policies = policyVersionsSchema.parse({
    terms: env.CODOMAIN_TERMS_VERSION,
    privacy: env.CODOMAIN_PRIVACY_VERSION,
  });
  const configuredLimits = env.CODOMAIN_ACCOUNT_LINK_LIMITS;
  const limits = configuredLimits
    ? limitsSchema.parse(JSON.parse(configuredLimits) as unknown)
    : defaultLimits;
  const trustedProxy = env.CODOMAIN_TRUSTED_PROXY_IP;
  if (trustedProxy && !isIP(trustedProxy))
    throw new Error("Invalid trusted Identity proxy.");
  const sessionLimit = z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.int().positive())
    .parse(env.CODOMAIN_PANEL_SESSION_LIMIT || "5");
  const googleClientId = env.CODOMAIN_GOOGLE_CLIENT_ID;
  const googleClientSecret = env.CODOMAIN_GOOGLE_CLIENT_SECRET;
  if (Boolean(googleClientId) !== Boolean(googleClientSecret)) {
    throw new Error("Google sign-in requires client ID and client secret.");
  }

  const platformAddresses = readPlatformAddresses(env, runtime.panelOrigin);
  const seoFiles = new PrivateUploadFiles(
    env.CODOMAIN_UPLOAD_DIRECTORY ?? "/var/lib/codomain/uploads",
  );
  const mcpOrigin =
    env.CODOMAIN_MCP_ORIGIN ??
    (runtime.panelOrigin.startsWith("https://")
      ? runtime.panelOrigin
      : "https://localhost:8443");
  const mcpUrl = new URL(mcpOrigin);
  if (
    mcpUrl.protocol !== "https:" ||
    mcpUrl.username ||
    mcpUrl.password ||
    mcpUrl.pathname !== "/" ||
    mcpUrl.search ||
    mcpUrl.hash
  ) {
    throw new Error("Invalid MCP HTTPS origin.");
  }
  const database = createLocalDataSource(env, [
    identityPersistence,
    communicationsPersistence,
    usagePersistence,
    sitesPersistence,
    contentPersistence,
    publishingPersistence,
  ]);
  await database.initialize();
  const redis = new Redis({ host: runtime.redisHost, maxRetriesPerRequest: 1 });
  const subscriber = redis.duplicate();
  const revocations = revocationWatcher(subscriber);
  const beforeApplicationShutdown = () => {
    subscriber.disconnect();
    revocations.closeAll();
  };
  const onApplicationShutdown = async () => {
    redis.disconnect();
    await database.destroy();
  };
  try {
    const sitePorts = {
      lockCapacity: lockSiteCapacity,
      lockEligibleOwner: lockVerifiedSiteOwner,
      revokeDraftLink,
      clearLiveSelection,
      rotateDraftLink: rotatePrivateLinks,
      createDraft: createEmptySiteDraft,
      discardDraftLease: discardSiteDraftLease,
      recordCreation: recordSiteCreation,
      recordActivity: recordSiteActivity,
      addressChangeLimit: readSiteAddressChangeLimit,
    };
    const createSite = (
      accountId: string,
      key: string,
      input: { name: string; label: string; description?: string },
    ) =>
      runSiteMutation(
        database,
        accountId,
        key,
        createHash("sha256")
          .update(
            JSON.stringify([
              input.name,
              input.label,
              input.description ?? null,
            ]),
          )
          .digest("hex"),
        async (manager) => {
          const sites = createSiteCommands(
            manager,
            sitePorts,
            platformAddresses,
          );
          const result = await sites.allocation.create(
            { accountId, channel: "panel" },
            input,
          );
          if (result.status === "owner-ineligible")
            throw new UnauthorizedException();
          if (result.status !== "created")
            return createSiteResultSchema.parse(result);
          return {
            status: result.status,
            siteId: result.siteId,
            draftId: result.draftId,
            hostname: sites.hostname(result.label),
          };
        },
        createSiteResultSchema.parse,
      );
    const siteCatalog = (accountId: string) =>
      database.transaction(async (manager) => {
        const now = new Date();
        const owned = await listOwnedSites(manager, accountId);
        const generations = await readSiteLinkGenerations(manager, accountId);
        // Trashed and purging sites serve nothing, so they have no generation.
        const served = owned.flatMap(({ id }) => {
          const generation = generations.get(id);
          return generation === undefined ? [] : [{ id, generation }];
        });
        const heads = await readSiteVersionHeads(manager, served);
        const traffic = await readSiteTrafficMonths(
          manager,
          accountId,
          served.map(({ id }) => id),
          now,
        );
        return siteCatalogSchema.parse(
          owned.map((site) => ({
            id: site.id,
            name: site.name,
            state: site.state,
            label: site.label,
            hostname: `${site.label}.${platformAddresses.suffix}`,
            trashExpiresAt: site.trashExpiresAt?.toISOString() ?? null,
            liveVersion: heads.get(site.id)?.live ?? null,
            previewVersion: heads.get(site.id)?.preview ?? null,
            traffic: traffic.get(site.id) ?? null,
          })),
        );
      });
    const storageUse = (accountId: string) =>
      database.transaction(async (manager) => {
        const used = await readRetainedStorageUsage(manager, accountId, null);
        const { accountBytes } = await readStorageLimits(
          manager,
          accountId,
          null,
        );
        return storageUseSchema.parse({
          usedBytes: String(used),
          availableBytes: String(Math.max(0, accountBytes - used)),
          totalBytes: String(accountBytes),
        });
      });
    const draftCommands = new PostgresDraftLeases(
      database.manager,
      readDraftLeaseSeconds(undefined),
    );
    const authorizeDraft =
      (accountId: string) =>
      async (manager: typeof database.manager, siteId: string) =>
        (await lockVerifiedSiteOwner(manager, accountId)) &&
        (await lockOwnedActiveSite(manager, accountId, siteId));
    const readDraftRouting = (accountId: string, siteId: string) =>
      database.transaction(async (manager) => {
        if (!(await authorizeDraft(accountId)(manager, siteId)))
          return undefined;
        const draft = await readSiteDraft(manager, siteId);
        return (
          draft && {
            draftId: draft.id,
            revision: draft.revision,
            settings: versionSettingsSchema.parse(draft.settings ?? {}),
          }
        );
      });
    const updateDraftRouting = (
      accountId: string,
      siteId: string,
      key: string,
      input: DraftRouting,
    ) =>
      runSiteMutation(
        database,
        accountId,
        key,
        createHash("sha256")
          .update(JSON.stringify(["draft-routing", siteId, input]))
          .digest("hex"),
        async (manager) => {
          if (!(await lockVerifiedSiteOwner(manager, accountId)))
            return { status: "not-found" } as const;
          const site = await lockDraftLinkSite(manager, accountId, siteId);
          if (!site) return { status: "not-found" } as const;
          const lease = await new PostgresDraftLeases(
            manager,
            readDraftLeaseSeconds(undefined),
          ).read(siteId, async () => true);
          if (lease.status !== "read") return lease;
          if (lease.lease) return { status: "busy" } as const;
          if (
            lease.draftId !== input.draftId ||
            lease.revision !== input.revision
          )
            return { status: "stale" } as const;
          const draft = await readSiteDraft(manager, siteId);
          const redirectLimit = await readContentLimit(
            manager,
            accountId,
            "redirects",
            maximumRedirectRules,
          );
          if (input.settings.redirects.length > redirectLimit)
            return { status: "invalid-redirects" } as const;
          const result = await saveDraftRouting(
            manager,
            siteId,
            input,
            input.settings,
            versionSettingsSchema.parse(draft?.settings ?? {}),
          );
          if (
            result.status === "saved" &&
            (
              await listSnapshotPaths(manager, {
                accountId,
                siteId,
                snapshotId: input.draftId,
              })
            ).size
          )
            await ensureDraftLink(
              manager,
              siteId,
              input.draftId,
              site.generation,
            );
          return result;
        },
        draftRoutingResultSchema.parse,
        {
          authorize: (manager) => authorizeDraft(accountId)(manager, siteId),
          denied: { status: "not-found" },
        },
      );
    const readSiteIndexing = (accountId: string, siteId: string) =>
      database.transaction(async (manager) => {
        if (!(await lockVerifiedSiteOwner(manager, accountId)))
          return undefined;
        const site = await lockDraftLinkSite(
          manager,
          accountId,
          siteId,
          "pessimistic_read",
        );
        return site && { enabled: site.liveIndexing };
      });
    const updateSiteIndexing = (
      accountId: string,
      siteId: string,
      key: string,
      enabled: boolean,
    ) =>
      runSiteMutation(
        database,
        accountId,
        key,
        createHash("sha256")
          .update(JSON.stringify(["indexing", siteId, enabled]))
          .digest("hex"),
        async (manager) => {
          if (!(await lockVerifiedSiteOwner(manager, accountId)))
            return { status: "not-found" } as const;
          const site = await lockDraftLinkSite(manager, accountId, siteId);
          if (!site) return { status: "not-found" } as const;
          if (site.liveIndexing !== enabled) {
            await setSiteLiveIndexing(manager, accountId, siteId, enabled);
            await recordSiteActivity(
              manager,
              { accountId, channel: "panel" },
              siteId,
              new Date(),
              enabled ? "site.indexing-enabled" : "site.indexing-disabled",
            );
          }
          return { enabled };
        },
        siteIndexingResultSchema.parse,
        {
          authorize: (manager) => authorizeDraft(accountId)(manager, siteId),
          denied: { status: "not-found" },
        },
      );
    const readDraftLease = async (accountId: string, siteId: string) =>
      siteDraftLeaseSchema.parse(
        await draftCommands.read(siteId, authorizeDraft(accountId)),
      );
    const releaseDraftLease = (
      accountId: string,
      siteId: string,
      key: string,
      input: z.infer<typeof releaseDraftLeaseSchema>,
    ) =>
      runSiteMutation(
        database,
        accountId,
        key,
        createHash("sha256")
          .update(JSON.stringify(["force-draft-lease", siteId, input]))
          .digest("hex"),
        async (manager) =>
          releaseDraftLeaseResultSchema.parse(
            await new PostgresDraftLeases(
              manager,
              readDraftLeaseSeconds(undefined),
            ).forceRelease(
              siteId,
              input.leaseId,
              input.processing,
              authorizeDraft(accountId),
              (transaction, now) =>
                recordSiteActivity(
                  transaction,
                  { accountId, channel: "panel" },
                  siteId,
                  now,
                  "draft.lease-force-released",
                ),
            ),
          ),
        releaseDraftLeaseResultSchema.parse,
        {
          authorize: (manager) => authorizeDraft(accountId)(manager, siteId),
          denied: { status: "not-found" },
        },
      );
    const changeSiteLifecycle = (
      accountId: string,
      key: string,
      input: z.infer<typeof siteLifecycleSchema>,
    ) =>
      runSiteMutation(
        database,
        accountId,
        key,
        createHash("sha256").update(JSON.stringify(input)).digest("hex"),
        async (manager) => {
          const owner = { accountId, channel: "panel" } as const;
          const sites = createSiteCommands(
            manager,
            sitePorts,
            platformAddresses,
          );
          const result =
            input.action === "rename"
              ? await sites.address.execute(owner, input.siteId, input.label)
              : input.action === "purge"
                ? await new PostgresSitePurge(manager, {
                    lockEligibleOwner: lockVerifiedSiteOwner,
                    recordPending: recordPendingSiteDeletion,
                  }).confirm(owner, input.siteId, input.confirmation)
                : await sites.trash.change(owner, input.siteId, input.action);
          if (result.status === "owner-ineligible")
            throw new UnauthorizedException();
          if ("label" in result)
            return siteLifecycleResultSchema.parse({
              ...result,
              hostname: sites.hostname(result.label),
            });
          if (result.status === "trashed")
            return siteLifecycleResultSchema.parse({
              ...result,
              expiresAt: result.expiresAt.toISOString(),
            });
          return siteLifecycleResultSchema.parse(result);
        },
        siteLifecycleResultSchema.parse,
      );
    const siteVersions = (accountId: string, siteId: string) =>
      database.transaction(async (manager) => {
        if (!(await authorizeDraft(accountId)(manager, siteId)))
          return undefined;
        const state = await readPublishingSite(manager, siteId);
        const versions = await listSiteVersions(manager, siteId);
        return siteVersionsSchema.parse(
          versions.map((version) => ({
            id: version.id,
            number: version.number,
            description: version.description,
            createdAt: version.createdAt.toISOString(),
            live: version.id === state.liveVersionId,
            trashExpiresAt: version.trashExpiresAt?.toISOString() ?? null,
          })),
        );
      });
    const ownsSeoVersion = async (
      manager: typeof database.manager,
      accountId: string,
      siteId: string,
      versionId: string,
    ) =>
      Boolean(await authorizeDraft(accountId)(manager, siteId)) &&
      (await readSeoVersion(manager, versionId))?.siteId === siteId;
    const siteSeoReport = (
      accountId: string,
      siteId: string,
      versionId: string,
    ) =>
      database.transaction(async (manager) => {
        if (!(await ownsSeoVersion(manager, accountId, siteId, versionId)))
          return undefined;
        return seoStatusView(await readSeoReport(manager, versionId));
      });
    const analyzeSiteSeo = (
      accountId: string,
      siteId: string,
      versionId: string,
      key: string,
    ) =>
      runSiteMutation(
        database,
        accountId,
        key,
        createHash("sha256")
          .update(JSON.stringify(["seo-analyze", siteId, versionId]))
          .digest("hex"),
        async (manager) => {
          if (!(await ownsSeoVersion(manager, accountId, siteId, versionId)))
            return { status: "not-found" } as const;
          await scheduleSeoReport(manager, versionId, new Date(), true);
          return { status: "queued" } as const;
        },
        seoQueueResultSchema.parse,
        {
          authorize: (manager) =>
            ownsSeoVersion(manager, accountId, siteId, versionId),
          denied: { status: "not-found" } as const,
        },
      );
    const versionLifecycle = (
      accountId: string,
      siteId: string,
      key: string,
      input: VersionLifecycle,
    ) =>
      runSiteMutation(
        database,
        accountId,
        key,
        createHash("sha256")
          .update(JSON.stringify(["version-lifecycle", siteId, input]))
          .digest("hex"),
        async (manager) => {
          await lockStorageCapacity(manager, accountId, siteId);
          if (
            !(await lockVerifiedSiteOwner(manager, accountId)) ||
            !(await lockOwnedActiveSite(
              manager,
              accountId,
              siteId,
              "pessimistic_write",
            ))
          )
            return { status: "not-found" } as const;
          if (input.action === "preview") {
            const site = await lockDraftLinkSite(manager, accountId, siteId);
            if (!site) return { status: "not-found" } as const;
            const preview = await issueVersionPreview(
              manager,
              siteId,
              input.versionId,
              site.generation,
            );
            return preview.status === "preview-ready"
              ? {
                  status: preview.status,
                  previewUrl: `http://pr-${preview.token}.${site.label}.${platformAddresses.suffix}`,
                }
              : preview;
          }
          const now = new Date();
          return changeVersionLifecycle(
            manager,
            siteId,
            input,
            now,
            (_ids, versions) =>
              recordPendingVersionDeletions(
                manager,
                { accountId, siteId },
                versions,
                now,
              ),
            input.action === "restore"
              ? await readVersionLimit(manager, accountId)
              : undefined,
          );
        },
        versionLifecycleResultSchema.parse,
        {
          authorize: (manager) => authorizeDraft(accountId)(manager, siteId),
          denied: { status: "not-found" },
        },
      );
    const resetOwnedDraft = async (
      manager: typeof database.manager,
      accountId: string,
      siteId: string,
      input: DraftReset,
      site: { label: string; generation: number },
    ) => {
      const drafts = new PostgresDraftLeases(
        manager,
        readDraftLeaseSeconds(undefined),
      );
      const current = await drafts.read(siteId, async () => true);
      if (current.status !== "read") return current;
      if (
        current.draftId !== input.draftId ||
        current.revision !== input.revision
      )
        return { status: "stale" } as const;
      if (current.lease && input.decision?.action !== "cancel")
        return { status: "busy" } as const;
      const draft = await readSiteDraft(manager, siteId);
      const settings = versionSettingsSchema.parse(draft?.settings ?? {});
      return resetDraftVersion(
        manager,
        {
          siteId,
          accountId,
          snapshotId: current.draftId,
          revision: current.revision,
          settings,
        },
        input,
        site.generation,
        new Date(),
        {
          snapshot: readDraftSnapshot,
          reset: resetSiteDraft,
          versionLimit: () => readVersionLimit(manager, accountId),
          validateSitemap: async (transaction, { snapshotId }) =>
            validateSnapshotSitemap({
              ...(await readStaticSnapshot(
                transaction,
                { accountId, siteId, snapshotId },
                seoFiles,
                AbortSignal.timeout(15_000),
              )),
              settings,
              origin: new URL(
                `http://${site.label}.${platformAddresses.suffix}`,
              ),
            }),
        },
      );
    };
    const resetDraft = (
      accountId: string,
      siteId: string,
      key: string,
      input: DraftReset,
    ) =>
      runSiteMutation(
        database,
        accountId,
        key,
        createHash("sha256")
          .update(JSON.stringify(["reset-draft", siteId, input]))
          .digest("hex"),
        async (manager) => {
          await lockStorageCapacity(manager, accountId, siteId);
          if (!(await lockVerifiedSiteOwner(manager, accountId)))
            return { status: "not-found" } as const;
          const site = await lockDraftLinkSite(manager, accountId, siteId);
          if (!site) return { status: "not-found" } as const;
          return resetOwnedDraft(manager, accountId, siteId, input, site);
        },
        draftResetResultSchema.parse,
        {
          authorize: (manager) => authorizeDraft(accountId)(manager, siteId),
          denied: { status: "not-found" },
        },
      );
    const updatePublication = (
      accountId: string,
      siteId: string,
      key: string,
      input: Publication,
    ) =>
      runSiteMutation(
        database,
        accountId,
        key,
        createHash("sha256")
          .update(JSON.stringify(["publication", siteId, input]))
          .digest("hex"),
        async (manager) => {
          if (input.kind === "publish" && input.replacement)
            await lockStorageCapacity(manager, accountId, siteId);
          if (!(await lockVerifiedSiteOwner(manager, accountId)))
            return { status: "not-found" } as const;
          const site = await lockDraftLinkSite(manager, accountId, siteId);
          if (!site) return { status: "not-found" } as const;
          const replacement =
            input.kind === "publish" ? input.replacement : undefined;
          return publicationResultSchema.parse(
            await changePublication(manager, siteId, input, {
              verify: ({ id }) =>
                verifySnapshotAvailability(
                  manager,
                  { accountId, siteId, snapshotId: id },
                  seoFiles,
                ),
              async setOnline(online) {
                await setOwnedSiteOnline(manager, accountId, siteId, online);
                await recordSiteActivity(
                  manager,
                  { accountId, channel: "panel" },
                  siteId,
                  new Date(),
                  online ? "site.published" : "site.unpublished",
                );
              },
              ...(replacement && {
                replaceDraft: ({ id }) =>
                  resetOwnedDraft(
                    manager,
                    accountId,
                    siteId,
                    {
                      ...replacement,
                      target: { kind: "version", versionId: id },
                    },
                    site,
                  ),
              }),
            }),
          );
        },
        publicationResultSchema.parse,
        {
          authorize: (manager) => authorizeDraft(accountId)(manager, siteId),
          denied: { status: "not-found" },
        },
      );
    await subscriber.subscribe(
      panelRevocationsChannel,
      activityChannel,
      mcpOperationUpdatesChannel,
      notificationUpdatesChannel,
    );
    const sessions = new RedisPanelSessions(redis, runtime.key);
    const adminStore = new PostgresAdminBootstrap(
      database,
      recordAdminAudit,
      activateSmtpForSetup,
    );
    const adminAccessStore = new PostgresAdminAccess(
      database,
      recordAdminAudit,
      async (manager, adminId, codeId, occurredAt) => {
        await recordAdministratorRecoveryCodeUse(
          manager,
          adminId,
          codeId,
          occurredAt,
        );
      },
    );
    const smtpSettings = new PostgresSmtpSettings(database);
    const adminMail = createAdminSmtpMail(runtime.key, database.manager);
    const adminSmtp = createAdminSmtpSettingsCipher(runtime.key);
    const adminPasswordAttempts = new RedisPasswordAttempts(
      redis,
      createHmac("sha256", runtime.key)
        .update("admin-password-attempt")
        .digest(),
    );
    const adminAccess = new AdminAccess(
      adminAccessStore,
      new RedisAdminSessions(redis),
      adminPasswordAttempts,
      passwordIdentitySecurity,
      loginOtpSecurity(runtime.key),
      verifyPassword,
      async (admin, code) => {
        const envelope = await smtpSettings.active();
        return envelope
          ? adminMail.deliverCode(
              adminSmtp.open(envelope),
              admin.email,
              admin.language,
              code,
            )
          : false;
      },
    );
    const adminActions = new PostgresAdminActionChallenges(
      database,
      adminPasswordAttempts,
      loginOtpSecurity(runtime.key),
      async (admin, code) => {
        const envelope = await smtpSettings.active();
        return envelope
          ? adminMail.deliverCode(
              adminSmtp.open(envelope),
              admin.email,
              admin.language,
              code,
              "action",
            )
          : false;
      },
    );
    const adminBootstrap = new AdminBootstrap(
      adminStore,
      passwordIdentitySecurity,
    );
    const adminSupport = new PostgresAdminSupport(
      database,
      loginOtpSecurity(runtime.key),
      recordAdminAudit,
      async (admin, code) => {
        const envelope = await smtpSettings.active();
        return envelope
          ? adminMail.deliverCode(
              adminSmtp.open(envelope),
              admin.email,
              admin.language,
              code,
              "support",
            )
          : false;
      },
      async (manager, { accountId, challengeId, startedAt }) => {
        await recordSupportStartedNotification(manager, {
          accountId,
          supportId: challengeId,
          occurredAt: startedAt,
        });
        await recordCriticalIntent(manager, challengeId, startedAt);
      },
      readSupportDuration(env.CODOMAIN_SUPPORT_DURATION_MINUTES),
    );
    const adminSetup = new AdminSetup(
      adminStore,
      passwordIdentitySecurity,
      loginOtpSecurity(runtime.key),
      adminMail,
    );
    await sessions.indexExistingSessions();
    const cipher = createAccountLinkCipher(runtime.key);
    const accounts = new PostgresPasswordAccounts(
      database,
      cipher.seal,
      recordCriticalIntent,
      (manager, accountId, sessionVersion, occurredAt) =>
        recordSuspensionChange(manager, {
          kind: "customer-session-revocation",
          accountId,
          siteId: null,
          suspendedAt: null,
          endsAt: null,
          occurredAt,
          sessionVersion,
          passwordRenewalRequired: true,
        }),
    );
    const accountLinks = new RedisAccountLinkLimiter(
      redis,
      limits,
      runtime.key,
    );
    const identity = new PasswordIdentity(
      accounts,
      passwordIdentitySecurity,
      accountLinks,
      policies,
      () => new Date(),
    );
    const attempts = new RedisPasswordAttempts(redis, runtime.key);
    const authentication = new PanelAuthentication(
      accounts,
      attempts,
      sessions,
      verifyPassword,
    );
    const challengeStore = new PostgresLoginChallenges(
      database,
      createLoginOtpCipher(runtime.key),
      recordCriticalIntent,
    );
    const otpSecurity = loginOtpSecurity(runtime.key);
    const exportFiles = new PrivateExportFiles(env.CODOMAIN_EXPORT_DIRECTORY);
    const challenges = new LoginChallenges(
      challengeStore,
      otpSecurity,
      Date.now,
    );
    const activity = new PostgresSignInActivity(database, recordCriticalIntent);
    async function recordActivity(
      entry: Parameters<typeof activity.record>[0],
    ) {
      await activity.record(entry);
      if (entry.accountId) {
        await redis.publish(activityChannel, entry.accountId).catch(() => {
          console.error("Unable to signal sign-in activity update.");
        });
      }
    }
    const login = new CustomerLogin(
      accounts,
      challenges,
      new RedisLoginAdmissions(redis),
      async (details, replacement) => {
        const admitted = await sessions.issueManaged(
          details.accountId,
          details.credentialVersion,
          details,
          await readPanelSessionLimit(
            database.manager,
            details.accountId,
            sessionLimit,
          ),
          replacement,
        );
        if (admitted.status !== "issued") return admitted;
        try {
          const account = await accounts.findById(details.accountId);
          if (
            !account ||
            account.sessionVersion !== details.credentialVersion
          ) {
            throw new Error("Panel admission lost its eligibility.");
          }
          await attempts.succeeded(account.email);
          await recordActivity({ ...details, outcome: "success" });
        } catch (error) {
          await sessions.revoke(admitted.token);
          throw error;
        }
        return admitted;
      },
      (details) => recordActivity({ ...details, outcome: "incorrect-otp" }),
    );
    const google =
      googleClientId && googleClientSecret
        ? new GoogleSignIn(
            new GoogleOpenId({
              clientId: googleClientId,
              clientSecret: googleClientSecret,
              redirectUri: `${runtime.panelOrigin}/api/v1/account/google/callback`,
            }),
            new RedisGoogleRedirects(redis),
            new GoogleAccounts(accounts, policies, () => new Date()),
            () => randomBytes(32).toString("base64url"),
          )
        : undefined;
    async function verifiedOwner(token: string) {
      const active = await authentication.read(token);
      if (!active?.verified) return undefined;
      const owner = await accounts.findById(active.session.accountId);
      if (
        owner?.verifiedAt &&
        owner.sessionVersion === active.session.sessionVersion
      ) {
        return { owner, session: active.session };
      }
    }
    const events: PanelEventsDependencies = {
      panelOrigin: runtime.panelOrigin,
      async authenticate(token): Promise<PanelEventsSession | undefined> {
        const account = await authentication.read(token);
        if (!account?.verified) return undefined;
        const { accountId, expiresAt } = account.session;
        const watch = revocations.watch(
          [sessions.revocationKey(token), `account:${accountId}`],
          expiresAt,
        );
        // Subscribe first, then check durable eligibility again to close the read/subscribe race.
        try {
          if (
            (await authentication.read(token))?.verified &&
            !watch.revoked.aborted
          ) {
            return { recipient: accountId, ...watch };
          }
          watch.close();
        } catch (error) {
          watch.close();
          throw error;
        }
      },
      eventsFor: (recipient) =>
        concat(
          of({ id: randomUUID(), kind: "refresh" }),
          fromEvent<[string, string]>(subscriber, "message").pipe(
            filter(
              ([channel, id]) =>
                (channel === activityChannel ||
                  channel === notificationUpdatesChannel ||
                  channel === mcpOperationUpdatesChannel) &&
                id === recipient,
            ),
            map(([channel]) => ({
              id: randomUUID(),
              kind:
                channel === mcpOperationUpdatesChannel
                  ? "jobs.changed"
                  : "notifications.changed",
            })),
          ),
        ),
    };
    return {
      adminBootstrap,
      adminAccess,
      adminSupport,
      findAdminRestorePreview: (digest: string) =>
        findAdminRestorePreview(redis, digest),
      requestAdminRestore: (
        actor: Parameters<typeof requestAdminRestore>[2],
        input: Parameters<typeof requestAdminRestore>[3],
      ) => requestAdminRestore(database, redis, actor, input),
      readAdminRestoreStatus: (adminId: string, requestId: string) =>
        readAdminRestoreStatus(database, redis, adminId, requestId),
      beginAdminAction: async (
        session: Parameters<typeof adminActions.begin>[0],
        command: Parameters<typeof serializeAdminAction>[0],
        password: string,
        ip: string,
      ) => {
        if (
          command.kind === "scoped-restore" &&
          !(await findMatchingAdminRestorePreview(redis, command))
        ) {
          return { status: "denied" as const };
        }
        return adminActions.begin(
          session,
          serializeAdminAction(command),
          password,
          ip,
        );
      },
      confirmAdminAction: (
        session: Parameters<typeof adminActions.confirm>[0],
        command: Parameters<typeof serializeAdminAction>[0],
        challengeId: string,
        code: string,
      ) =>
        adminActions.confirm(
          session,
          serializeAdminAction(command),
          challengeId,
          code,
          async (manager) => {
            const preview =
              command.kind === "scoped-restore"
                ? await findMatchingAdminRestorePreview(redis, command)
                : undefined;
            return applyAdminAction(
              manager,
              session,
              command,
              preview?.expiresAt,
            );
          },
        ),
      changeSuspension: (
        actor: Parameters<typeof changeAdminSuspension>[1],
        command: Parameters<typeof changeAdminSuspension>[2],
      ) => changeAdminSuspension(database, actor, command),
      changeExportRestriction: (
        actor: Parameters<typeof changeAdminExportRestriction>[1],
        command: Parameters<typeof changeAdminExportRestriction>[2],
      ) => changeAdminExportRestriction(database, actor, command),
      listAdminCustomers: (
        actor: Parameters<typeof listAdminCustomerPage>[1],
        query: Parameters<typeof listAdminCustomerPage>[2],
      ) => listAdminCustomerPage(database, actor, query),
      readAdminCustomer: (
        actor: Parameters<typeof readAdminCustomerDetail>[1],
        accountId: string,
      ) =>
        readAdminCustomerDetail(
          database,
          actor,
          accountId,
          platformAddresses.suffix,
        ),
      listAdminAudit: (
        actor: Parameters<typeof readAdminAuditPage>[1],
        query: Parameters<typeof readAdminAuditPage>[2],
      ) => readAdminAuditPage(database, actor, query),
      grantAdminTrafficTopUp: (
        actor: Parameters<typeof grantAdminTrafficTopUp>[1],
        command: Parameters<typeof grantAdminTrafficTopUp>[2],
      ) => grantAdminTrafficTopUp(database, actor, command),
      changeAdminLimit: (
        actor: Parameters<typeof changeAdminLimit>[1],
        command: Parameters<typeof changeAdminLimit>[2],
      ) => changeAdminLimit(database, actor, command),
      changeMaintenance: (
        actor: Parameters<typeof changeMaintenance>[1],
        command: Parameters<typeof changeMaintenance>[2],
      ) => changeMaintenance(database, actor, command),
      activeMaintenance: (surface: string) =>
        activeMaintenance(database.manager, surface),
      replaceSmtp: async (
        actor: Parameters<typeof lockActiveAdmin>[1],
        settings: Parameters<typeof adminMail.test>[0],
      ) => {
        const current = await database.transaction((manager) =>
          lockActiveAdmin(manager, actor),
        );
        if (!current) return "unauthorized";
        const previous = await smtpSettings.active();
        const tested =
          previous !== null &&
          (await adminMail
            .test(settings, current.email, current.language)
            .catch(() => false));
        const changed = await smtpSettings.repair(
          previous,
          tested ? adminMail.seal(settings) : undefined,
          (manager, outcome) =>
            recordAdminAudit(manager, {
              action: "smtp.replace",
              actor: actor.adminId,
              outcome,
              occurredAt: new Date(),
              details: { next: settings.connection.kind },
            }),
          async (manager) => Boolean(await lockActiveAdmin(manager, actor)),
        );
        return changed ? "changed" : tested ? "conflict" : "test-failed";
      },
      mailDeliveryPolicy: () => readMailDeliveryPolicy(database.manager),
      changeMailDeliveryPolicy: (
        actor: Parameters<typeof changeMailDeliveryPolicy>[1],
        settings: Parameters<typeof changeMailDeliveryPolicy>[2],
      ) => changeMailDeliveryPolicy(database, actor, settings),
      quotaMailHistory: () => readQuotaMailHistory(database.manager),
      mailSubmissionHistory: () => readMailSubmissionHistory(database.manager),
      announcementDrafts: () => listAnnouncementDrafts(database.manager),
      manageAnnouncement: async (
        actor: Parameters<typeof lockActiveAdmin>[1],
        command: AnnouncementManagement,
      ) => {
        const outcome = await database.transaction(async (manager) => {
          if (!(await lockActiveAdmin(manager, actor))) return undefined;
          const now = new Date();
          const result = await manageAnnouncement(
            manager,
            announcementReaders,
            recordCriticalIntent,
            command,
            now,
          );
          if (result.status === "changed") {
            await recordAdminAudit(manager, {
              action: `announcement.${command.action}`,
              actor: actor.adminId,
              outcome: "succeeded",
              occurredAt: now,
              details: {
                announcementId: command.id,
                announcementVersion: command.version,
                affectedAccounts: result.affected,
              },
            });
          }
          return result;
        });
        if (
          outcome?.status === "changed" &&
          command.action !== "resend-email"
        ) {
          try {
            for await (const recipients of dashboardAnnouncementRecipients(
              database.manager,
              command.id,
            )) {
              await Promise.all(
                recipients.map((accountId) =>
                  redis.publish(notificationUpdatesChannel, accountId),
                ),
              );
            }
          } catch {
            console.error("Unable to signal a committed announcement change.");
          }
        }
        return outcome;
      },
      announcementReport: (id: string) =>
        readAnnouncementReport(database.manager, id),
      announcementCsv: (id: string) =>
        openAnnouncementCsv(database.manager, id),
      announcementVersions: (id: string, before?: number) =>
        listAnnouncementVersions(database.manager, id, before),
      announcementAudience: (filter: AnnouncementAudience) =>
        previewAnnouncementAudience(
          database.manager,
          announcementReaders,
          filter,
        ),
      scheduleAnnouncement: (
        actor: Parameters<typeof lockActiveAdmin>[1],
        input: AnnouncementSchedule,
      ) =>
        database.transaction(async (manager) => {
          if (!(await lockActiveAdmin(manager, actor))) return undefined;
          const now = new Date();
          const result = await scheduleAnnouncement(
            manager,
            announcementReaders,
            input,
            now,
          );
          if (result.status === "scheduled") {
            await recordAdminAudit(manager, {
              action: "announcement.schedule",
              actor: actor.adminId,
              outcome: "succeeded",
              occurredAt: now,
              details: {
                announcementId: input.id,
                announcementVersion: input.version,
              },
            });
          }
          return result;
        }),
      saveAnnouncementDraft: (
        actor: Parameters<typeof lockActiveAdmin>[1],
        command: AnnouncementDraftCommand,
      ) =>
        database.transaction(async (manager) => {
          if (!(await lockActiveAdmin(manager, actor))) return undefined;
          const now = new Date();
          const result = await saveAnnouncementDraft(manager, command, now);
          if (result.status === "saved") {
            await recordAdminAudit(manager, {
              action: `announcement.${command.action}`,
              actor: actor.adminId,
              outcome: "succeeded",
              occurredAt: now,
              details: {
                announcementId: result.draft.id,
                announcementVersion: result.draft.version,
              },
            });
          }
          return result;
        }),
      sendMailTemplateTest: async (
        actor: Parameters<typeof lockActiveAdmin>[1],
        input: MailTemplateInput,
      ) => {
        const current = await database.transaction((manager) =>
          lockActiveAdmin(manager, actor),
        );
        if (!current) return "unauthorized" as const;
        const active = await smtpSettings.active();
        const preview = previewAccountLinkTemplate(input);
        const label = input.language === "tr" ? "[Sınama] " : "[Test] ";
        const receipt = active
          ? await trackMailSubmission(
              database.manager,
              current.email,
              { template: "smtp-test", language: input.language },
              (messageId) =>
                submitConfiguredMailWithReceipt(adminSmtp.open(active), {
                  ...preview,
                  subject: label + preview.subject,
                  to: current.email,
                  messageId,
                }),
            )
          : undefined;
        const sent = receipt?.outcome === "sent";
        await recordAdminAudit(database.manager, {
          action: "mail.template.test",
          actor: actor.adminId,
          outcome: sent ? "succeeded" : "failed",
          occurredAt: new Date(),
          details: { mailTemplate: input.template, language: input.language },
        });
        return sent ? "sent" : "failed";
      },
      resendQuotaMail: (
        actor: Parameters<typeof resendQuotaMail>[1],
        ids: string[],
      ) => resendQuotaMail(database, actor, ids),
      operatorHealth: () =>
        readOperatorHealth(
          database,
          () => redis.ping(),
          async () => {
            const envelope = await smtpSettings.active();
            if (!envelope) return false;
            await verifyConfiguredSmtp(adminSmtp.open(envelope));
            return true;
          },
          env.CODOMAIN_UPLOAD_DIRECTORY ?? "/var/lib/codomain/uploads",
          {
            api: new URL("http://127.0.0.1:3001/api/v1/status"),
            mcp: new URL("http://mcp:3002/mcp/health"),
            web: new URL("http://web:3000/"),
            gateway: new URL("http://caddy:8080/health"),
            workerReady: async () =>
              (await redis.get(workerDispatchHeartbeat)) === "ready",
            scanner: { host: env.CODOMAIN_CLAMAV_HOST ?? "clamav", port: 3310 },
            certificateOrigin: new URL(runtime.panelOrigin),
            ...(env.CODOMAIN_BACKUP_STATUS_DIRECTORY && {
              backupDirectory: env.CODOMAIN_BACKUP_STATUS_DIRECTORY,
            }),
          },
        ),
      streamSupportFile: (accountId: string, sha256: string) =>
        seoFiles.streamVerified(accountId, sha256),
      adminManagement: new PostgresAdminManagement(
        database,
        recordAdminAudit,
        passwordIdentitySecurity,
      ),
      adminSetup,
      customerAccessOpen: () => adminAccessStore.customerAccessOpen(),
      draftDelivery: createDraftDelivery(database, platformAddresses.suffix),
      trafficDelivery: {
        confirm: (id: string, bytes: bigint) =>
          confirmTraffic(database.manager, id, bytes),
        close: (id: string, pageView: boolean) =>
          closeTraffic(database.manager, id, pageView),
      },
      createSite,
      mcpCredentialManagement: createMcpCredentialManagement(
        database,
        `${mcpUrl.origin}/mcp`,
      ),
      mcpOperations: (accountId: string) =>
        new PostgresMcpOperations(database.manager).listForOwner(accountId),
      siteCatalog,
      storageUse,
      usageReport: (accountId: string, query: UsageReportQuery) =>
        readAuthorizedCustomerUsage(
          database.manager,
          accountId,
          query,
          (manager) =>
            query.siteId
              ? authorizeDraft(accountId)(manager, query.siteId)
              : lockVerifiedSiteOwner(manager, accountId),
        ),
      siteVersions,
      readDraftRouting,
      updateDraftRouting,
      readSiteIndexing,
      updateSiteIndexing,
      siteSeoReport,
      analyzeSiteSeo,
      versionLifecycle,
      resetDraft,
      updatePublication,
      readDraftLease,
      releaseDraftLease,
      changeSiteLifecycle,
      panelOrigin: runtime.panelOrigin,
      trustedProxy,
      policies,
      sessions,
      identity,
      admitRegistration: (ip: string) =>
        accountLinks.admit({ action: "register", ip }),
      authentication,
      login,
      challenges,
      google,
      verifiedOwner,
      saveOnboarding: accounts.saveOnboarding.bind(accounts),
      setProfileLanguage: accounts.setProfileLanguage.bind(accounts),
      notificationPreferences: (id: string) =>
        readNotificationPreferences(database.manager, id),
      customerActivity: (id: string) => readSiteActivity(database.manager, id),
      beginOwnerAction: (
        details: LoginDetails,
        purpose: "schedule-deletion" | "cancel-deletion" | "export",
        token: string,
      ) =>
        challengeStore.beginOwnerAction(
          details,
          {
            purpose,
            sessionDigest: createHash("sha256").update(token).digest("hex"),
          },
          otpSecurity,
        ),
      confirmOwnerDeletion: (
        input: Omit<
          Parameters<typeof challengeStore.confirmOwnerAction>[0],
          "sessionDigest"
        >,
        token: string,
      ) =>
        challengeStore.confirmOwnerAction(
          {
            ...input,
            sessionDigest: createHash("sha256").update(token).digest("hex"),
          },
          otpSecurity,
          (manager) =>
            applyOwnerDeletion(
              manager,
              { id: input.accountId, sessionVersion: input.credentialVersion },
              input.purpose === "schedule-deletion" ? "schedule" : "cancel",
            ),
        ),
      confirmOwnerExport: (
        input: {
          id: string;
          code: string;
          accountId: string;
          credentialVersion: number;
        },
        token: string,
      ) =>
        challengeStore.confirmOwnerAction(
          {
            ...input,
            purpose: "export",
            sessionDigest: createHash("sha256").update(token).digest("hex"),
          },
          otpSecurity,
          (manager, now) => requestOwnerExport(manager, input.accountId, now),
        ),
      listOwnerExports: (accountId: string, dueAt: Date | null) =>
        listOwnerExports(database.manager, accountId, dueAt, new Date()),
      openOwnerExport(accountId: string, id: string) {
        return database.transaction(async (manager) => {
          const owner = await readOwnerExportProfile(
            manager,
            accountId,
            new Date(),
            "pessimistic_read",
          );
          if (!owner) return undefined;
          const archive = await readOwnerExportDownload(
            manager,
            accountId,
            id,
            owner.deletionDueAt,
            new Date(),
          );
          if (!archive) return undefined;
          const file = await exportFiles.openDownload(
            accountId,
            archive.archiveId,
          );
          return file && { ...file, expiresAt: archive.expiresAt };
        });
      },
      notificationRetention: () => readNotificationRetention(database.manager),
      saveNotificationRetention: (actor: string, days: number) =>
        database.transaction(async (manager) => {
          await saveNotificationRetention(manager, days);
          await recordAdminAudit(manager, {
            actor,
            action: "notifications.retention-updated",
            outcome: "succeeded",
            occurredAt: new Date(),
          });
        }),
      notificationInbox: (id: string) =>
        readNotificationInbox(database.manager, id, new Date()),
      customerAnnouncements: (id: string, language: "en" | "tr") =>
        listCustomerAnnouncements(database.manager, id, language, new Date()),
      updateCustomerAnnouncement: (
        id: string,
        command: CustomerAnnouncementCommand,
        language: "en" | "tr",
      ) =>
        updateCustomerAnnouncement(
          database.manager,
          id,
          command,
          new Date(),
          language,
        ),
      async updateNotificationInbox(
        id: string,
        command: NotificationInboxCommand,
      ) {
        if (
          await updateNotificationInbox(
            database.manager,
            id,
            command,
            new Date(),
          )
        ) {
          await redis.publish(notificationUpdatesChannel, id).catch(() => {
            console.error("Unable to signal customer notification update.");
          });
        }
      },
      saveNotificationPreference: (
        id: string,
        change: NotificationPreferenceChange,
      ) => saveNotificationPreference(database.manager, id, change),
      activity,
      recordPasswordFailure: (
        details: Omit<LoginDetails, "accountId" | "credentialVersion">,
        failure: { accountId: string | null; accountFailures: number },
      ) =>
        recordActivity({
          ...details,
          ...failure,
          outcome: "incorrect-password",
        }),
      configureLoginOtp: (id: string, version: number, enabled: boolean) =>
        accounts.configureLoginOtp(id, version, enabled),
      events,
      beforeApplicationShutdown,
      onApplicationShutdown,
    };
  } catch (error) {
    beforeApplicationShutdown();
    await onApplicationShutdown();
    throw error;
  }
}

export type AccountRuntime = NonNullable<
  Awaited<ReturnType<typeof createAccountRuntime>>
>;
