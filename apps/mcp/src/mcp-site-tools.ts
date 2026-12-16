import { createHash } from "node:crypto";
import {
  compareSeoReports,
  seoFindingLabel,
  seoFindingRemedy,
  seoStatusView,
} from "@codomain/contracts/seo";
import { z } from "zod";
import { usageReportSchema } from "@codomain/contracts/sites";
import {
  mcpSiteTools,
  queuedUploadSchema,
  versionSettingsSchema,
  maximumRedirectRules,
} from "@codomain/contracts/mcp-sites";
import {
  createEmptySiteDraft,
  cancelUploadSession,
  discardSiteDraftLease,
  listSnapshotPaths,
  PostgresDraftLeases,
  PostgresUploadAdmission,
  readUploadPolicy,
  readContentLimit,
  type UploadTransfer,
  readDraftLeaseSeconds,
  readSiteDraft,
  readDraftSnapshot,
  readStaticSnapshot,
  PrivateUploadFiles,
  resetSiteDraft,
  saveDraftRouting,
  verifySnapshotAvailability,
} from "@codomain/content/composition";
import { lockActiveMcpCredential } from "@codomain/identity/composition";
import {
  createLocalDataSource,
  PostgresMcpOperations,
  recordSiteActivity,
  readSiteActivity,
  recordSiteCreation,
  recordSiteLinkRevocation,
  type McpOperationActor,
} from "@codomain/operations/composition";
import {
  draftUrl,
  captureSiteVersion,
  changePublication,
  clearLiveSelection,
  issueVersionPreview,
  listSiteVersions,
  readPublishingSite,
  readVersionLimit,
  readSeoReport,
  readSeoVersion,
  scheduleSeoReport,
  validateSnapshotSitemap,
  ensureDraftLink,
  revokeDraftLink,
  revokePreview,
  resetDraftVersion,
  rotatePrivateLinks,
} from "@codomain/publishing/composition";
import {
  createSiteCommands,
  listOwnedSites,
  lockDraftLinkSite,
  lockOwnedActiveSite,
  readPlatformAddresses,
  setOwnedSiteOnline,
  setSiteLiveIndexing,
} from "@codomain/sites/composition";
import {
  lockSiteCapacity,
  lockStorageCapacity,
  readAuthorizedCustomerUsage,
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
  inactivitySeconds = readDraftLeaseSeconds(undefined),
  createTransfer?: (
    manager: Manager,
  ) => Pick<UploadTransfer, "resume" | "prepareCommit">,
  seoFiles: Pick<
    PrivateUploadFiles,
    "readVerified" | "hasVerified"
  > = new PrivateUploadFiles("/var/lib/codomain/uploads"),
) {
  const store = new PostgresMcpOperations(database.manager);
  const drafts = new PostgresDraftLeases(database.manager, inactivitySeconds);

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
              discardDraftLease: discardSiteDraftLease,
              revokeDraftLink,
              clearLiveSelection,
              rotateDraftLink: rotatePrivateLinks,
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
    const authorizeDraft = async (manager: Manager, siteId: string) =>
      (await lockActiveMcpCredential(manager, actor)) &&
      (await lockOwnedActiveSite(manager, actor.accountId, siteId));
    async function ownedSeoVersion(
      manager: Manager,
      siteId: string,
      versionId: string,
    ) {
      if (!(await authorizeDraft(manager, siteId))) return false;
      return (await readSeoVersion(manager, versionId))?.siteId === siteId;
    }
    const sitemapCheck = async (
      manager: Manager,
      siteId: string,
      snapshotId: string,
      label: string,
      settings: z.infer<typeof versionSettingsSchema>,
    ) =>
      validateSnapshotSitemap({
        ...(await readStaticSnapshot(
          manager,
          { accountId: actor.accountId, siteId, snapshotId },
          seoFiles,
          AbortSignal.timeout(15_000),
        )),
        settings,
        origin: new URL(`http://${label}.${addresses.suffix}`),
      });
    async function draftMutation<Result>(
      {
        idempotencyKey,
        ...command
      }: { idempotencyKey: string; siteId: string },
      execute: (manager: Manager) => Promise<Result>,
      deferred?: (result: Result) => boolean,
      authorize = authorizeDraft,
    ) {
      const fingerprint = createHash("sha256")
        .update(JSON.stringify([name, command]))
        .digest("hex");
      const outcome = await store.run(
        actor,
        idempotencyKey,
        fingerprint,
        name,
        execute,
        (manager) => authorize(manager, command.siteId),
        deferred,
      );
      if (outcome.status !== "result") return outcome;
      await notify(actor.accountId);
      const { operationId, result } = outcome.operation;
      return outcome.operation.status === "pending"
        ? outcome.operation
        : { operationId, result };
    }
    async function setPublicationOnline(
      manager: Manager,
      siteId: string,
      online: boolean,
    ) {
      await setOwnedSiteOnline(manager, actor.accountId, siteId, online);
      await recordSiteActivity(
        manager,
        { accountId: actor.accountId, channel: "mcp" },
        siteId,
        new Date(),
        online ? "site.published" : "site.unpublished",
      );
    }
    function publishVersion(
      manager: Manager,
      siteId: string,
      versionId: string,
    ) {
      return changePublication(
        manager,
        siteId,
        { kind: "publish", versionId },
        {
          verify: ({ id }) =>
            verifySnapshotAvailability(
              manager,
              { accountId: actor.accountId, siteId, snapshotId: id },
              seoFiles,
            ),
          setOnline: (online) => setPublicationOnline(manager, siteId, online),
        },
      );
    }
    const authorizePublication = async (manager: Manager, siteId: string) =>
      (await lockActiveMcpCredential(manager, actor)) &&
      (await lockOwnedActiveSite(
        manager,
        actor.accountId,
        siteId,
        "pessimistic_write",
      ));
    switch (name) {
      case "activity_list": {
        if (!mcpSiteTools[name].input.safeParse(input).success)
          return { status: "invalid-input" };
        return database.transaction(async (manager) =>
          (await lockActiveMcpCredential(manager, actor))
            ? { activity: await readSiteActivity(manager, actor.accountId) }
            : { status: "not-found" },
        );
      }
      case "usage_report": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const query = parsed.data;
        const report = await readAuthorizedCustomerUsage(
          database.manager,
          actor.accountId,
          query,
          (manager) =>
            query.siteId
              ? authorizeDraft(manager, query.siteId)
              : lockActiveMcpCredential(manager, actor),
        );
        return report
          ? usageReportSchema.parse(report)
          : { status: "not-found" };
      }
      case "draft_routing_set": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) {
          if (parsed.error.issues.some(({ path }) => path[0] === "settings"))
            return {
              status: "invalid-redirects",
              message:
                "Redirect paths must be local and must not be duplicated, chained or looped.",
            };
          return { status: "invalid-input" };
        }
        const { siteId, settings, draftId } = parsed.data;
        return draftMutation(parsed.data, (manager) =>
          new PostgresDraftLeases(manager, inactivitySeconds).withDraftWrite(
            siteId,
            actor.tokenId,
            parsed.data,
            (transaction) => authorizePublication(transaction, siteId),
            async (transaction, _now, renew) => {
              const site = await lockDraftLinkSite(
                transaction,
                actor.accountId,
                siteId,
              );
              if (!site) return { status: "not-found" };
              const draft = await readSiteDraft(transaction, siteId);
              const redirectLimit = await readContentLimit(
                transaction,
                actor.accountId,
                "redirects",
                maximumRedirectRules,
              );
              if (settings.redirects.length > redirectLimit)
                return { status: "invalid-redirects", limit: redirectLimit };
              const result = await saveDraftRouting(
                transaction,
                siteId,
                parsed.data,
                settings,
                versionSettingsSchema.parse(draft?.settings ?? {}),
              );
              if (
                result.status === "saved" &&
                (
                  await listSnapshotPaths(transaction, {
                    accountId: actor.accountId,
                    siteId,
                    snapshotId: draftId,
                  })
                ).size
              )
                await ensureDraftLink(
                  transaction,
                  siteId,
                  draftId,
                  site.generation,
                );
              if (result.status !== "stale") await renew();
              return result;
            },
          ),
        );
      }
      case "site_indexing": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId } = parsed.data;
        return database.transaction(async (manager) => {
          if (!(await lockActiveMcpCredential(manager, actor)))
            return { status: "not-found" };
          const site = await lockDraftLinkSite(
            manager,
            actor.accountId,
            siteId,
            "pessimistic_read",
          );
          return site
            ? { enabled: site.liveIndexing }
            : { status: "not-found" };
        });
      }
      case "site_indexing_set": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId, enabled } = parsed.data;
        return draftMutation(parsed.data, async (manager) => {
          if (!(await lockActiveMcpCredential(manager, actor)))
            return { status: "not-found" };
          const site = await lockDraftLinkSite(
            manager,
            actor.accountId,
            siteId,
          );
          if (!site) return { status: "not-found" };
          if (site.liveIndexing !== enabled) {
            await setSiteLiveIndexing(
              manager,
              actor.accountId,
              siteId,
              enabled,
            );
            await recordSiteActivity(
              manager,
              { accountId: actor.accountId, channel: "mcp" },
              siteId,
              new Date(),
              enabled ? "site.indexing-enabled" : "site.indexing-disabled",
            );
          }
          return { enabled };
        });
      }
      case "preview_link_issue": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId, versionId } = parsed.data;
        return draftMutation(parsed.data, async (manager) => {
          if (!(await authorizePublication(manager, siteId)))
            return { status: "not-found" };
          const site = await lockDraftLinkSite(
            manager,
            actor.accountId,
            siteId,
          );
          if (!site) return { status: "not-found" };
          const preview = await issueVersionPreview(
            manager,
            siteId,
            versionId,
            site.generation,
          );
          return preview.status === "preview-ready"
            ? {
                status: preview.status,
                previewUrl: `http://pr-${preview.token}.${site.label}.${addresses.suffix}`,
              }
            : preview;
        });
      }
      case "site_unpublish": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId } = parsed.data;
        return draftMutation(parsed.data, async (manager) => {
          if (!(await authorizePublication(manager, siteId)))
            return { status: "not-found" };
          return changePublication(
            manager,
            siteId,
            { kind: "unpublish" },
            {
              verify: async () => false,
              setOnline: (online) =>
                setPublicationOnline(manager, siteId, online),
            },
          );
        });
      }
      case "version_publish": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId, versionId, replacement } = parsed.data;
        return draftMutation(parsed.data, async (manager) => {
          if (!replacement) {
            if (!(await authorizePublication(manager, siteId)))
              return { status: "not-found" };
            return publishVersion(manager, siteId, versionId);
          }
          await lockStorageCapacity(manager, actor.accountId, siteId);
          return new PostgresDraftLeases(
            manager,
            inactivitySeconds,
          ).withDraftWrite(
            siteId,
            actor.tokenId,
            replacement,
            (transaction) => authorizePublication(transaction, siteId),
            async (transaction, now) => {
              const site = await lockDraftLinkSite(
                transaction,
                actor.accountId,
                siteId,
              );
              if (!site) return { status: "not-found" };
              const draft = await readSiteDraft(transaction, siteId);
              const settings = versionSettingsSchema.parse(
                draft?.settings ?? {},
              );
              return changePublication(
                transaction,
                siteId,
                { kind: "publish", versionId },
                {
                  verify: ({ id }) =>
                    verifySnapshotAvailability(
                      transaction,
                      { accountId: actor.accountId, siteId, snapshotId: id },
                      seoFiles,
                    ),
                  setOnline: (online) =>
                    setPublicationOnline(transaction, siteId, online),
                  replaceDraft: ({ id }) =>
                    resetDraftVersion(
                      transaction,
                      {
                        siteId,
                        accountId: actor.accountId,
                        snapshotId: replacement.draftId,
                        revision: replacement.revision,
                        settings,
                      },
                      {
                        target: { kind: "version", versionId: id },
                        decision: replacement.decision,
                      },
                      site.generation,
                      now,
                      {
                        snapshot: readDraftSnapshot,
                        reset: resetSiteDraft,
                        versionLimit: () =>
                          readVersionLimit(transaction, actor.accountId),
                        validateSitemap: (manager, reference) =>
                          sitemapCheck(
                            manager,
                            siteId,
                            reference.snapshotId,
                            site.label,
                            settings,
                          ),
                      },
                    ),
                },
              );
            },
          );
        });
      }
      case "seo_report": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId, versionId, baselineVersionId, language } = parsed.data;
        return database.transaction(async (manager) => {
          if (!(await ownedSeoVersion(manager, siteId, versionId)))
            return { status: "not-found" };
          const status = seoStatusView(await readSeoReport(manager, versionId));
          if (
            baselineVersionId &&
            !(await ownedSeoVersion(manager, siteId, baselineVersionId))
          )
            return { status: "not-found" };
          const baseline =
            baselineVersionId &&
            seoStatusView(await readSeoReport(manager, baselineVersionId));
          const report = status.report && {
            ...status.report,
            pages: status.report.pages.map((page) => ({
              ...page,
              findings: page.findings.map((finding) => ({
                ...finding,
                message: seoFindingLabel(finding.code, language),
                ...(finding.outcome !== "pass" && {
                  remedy: seoFindingRemedy(finding.code, language),
                }),
              })),
            })),
          };
          return {
            ...status,
            report,
            ...(baseline && {
              baseline: {
                status: baseline.status,
                score: baseline.report?.score ?? null,
              },
              comparison: compareSeoReports(status.report, baseline.report),
            }),
          };
        });
      }
      case "seo_analyze": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId, versionId } = parsed.data;
        return draftMutation(
          parsed.data,
          async (manager) => {
            if (!(await ownedSeoVersion(manager, siteId, versionId)))
              return { status: "not-found" };
            await scheduleSeoReport(manager, versionId, new Date(), true);
            return { status: "queued" };
          },
          undefined,
          (manager) => ownedSeoVersion(manager, siteId, versionId),
        );
      }
      case "versions_list": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId } = parsed.data;
        return database.transaction(async (manager) => {
          if (!(await authorizeDraft(manager, siteId)))
            return { status: "not-found" };
          const state = await readPublishingSite(manager, siteId);
          const retained = (await listSiteVersions(manager, siteId)).filter(
            ({ trashExpiresAt }) => !trashExpiresAt,
          );
          return {
            versions: retained.map(
              ({ id, number, description, createdAt }) => ({
                versionId: id,
                number,
                description,
                createdAt: createdAt.toISOString(),
                live: id === state.liveVersionId,
              }),
            ),
          };
        });
      }
      case "draft_reset": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const command = parsed.data;
        return draftMutation(command, async (manager) => {
          await lockStorageCapacity(manager, actor.accountId, command.siteId);
          return new PostgresDraftLeases(
            manager,
            inactivitySeconds,
          ).withDraftWrite(
            command.siteId,
            actor.tokenId,
            command,
            async (transaction) =>
              (await lockActiveMcpCredential(transaction, actor)) &&
              (await lockOwnedActiveSite(
                transaction,
                actor.accountId,
                command.siteId,
                "pessimistic_write",
              )),
            async (transaction, now) => {
              const site = await lockDraftLinkSite(
                transaction,
                actor.accountId,
                command.siteId,
              );
              if (!site) return { status: "not-found" };
              const draft = await readSiteDraft(transaction, command.siteId);
              const settings = versionSettingsSchema.parse(
                draft?.settings ?? {},
              );
              return resetDraftVersion(
                transaction,
                {
                  siteId: command.siteId,
                  accountId: actor.accountId,
                  snapshotId: command.draftId,
                  revision: command.revision,
                  settings,
                },
                command,
                site.generation,
                now,
                {
                  snapshot: readDraftSnapshot,
                  reset: resetSiteDraft,
                  versionLimit: () =>
                    readVersionLimit(transaction, actor.accountId),
                  validateSitemap: (manager, reference) =>
                    sitemapCheck(
                      manager,
                      reference.siteId,
                      reference.snapshotId,
                      site.label,
                      settings,
                    ),
                },
              );
            },
          );
        });
      }
      case "draft_publish":
      case "version_capture": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId, description } = parsed.data;
        const capture = await draftMutation(parsed.data, async (manager) => {
          await lockStorageCapacity(manager, actor.accountId, siteId);
          return new PostgresDraftLeases(
            manager,
            inactivitySeconds,
          ).withDraftWrite(
            siteId,
            actor.tokenId,
            parsed.data,
            async (transaction) =>
              (await lockActiveMcpCredential(transaction, actor)) &&
              (await lockOwnedActiveSite(
                transaction,
                actor.accountId,
                siteId,
                "pessimistic_write",
              )),
            async (transaction, now) => {
              const site = await lockDraftLinkSite(
                transaction,
                actor.accountId,
                siteId,
              );
              if (!site) return { status: "not-found" };
              const draft = await readSiteDraft(transaction, siteId);
              const settings =
                parsed.data.settings ??
                versionSettingsSchema.parse(draft?.settings ?? {});
              if (parsed.data.settings) {
                const redirectLimit = await readContentLimit(
                  transaction,
                  actor.accountId,
                  "redirects",
                  maximumRedirectRules,
                );
                if (settings.redirects.length > redirectLimit)
                  return { status: "invalid-redirects", limit: redirectLimit };
              }
              const snapshot = await readDraftSnapshot(
                transaction,
                {
                  accountId: actor.accountId,
                  siteId,
                  snapshotId: parsed.data.draftId,
                },
                settings,
              );
              if (!snapshot) return { status: "missing-index" };
              if (
                !(await sitemapCheck(
                  transaction,
                  siteId,
                  parsed.data.draftId,
                  site.label,
                  settings,
                ))
              )
                return { status: "invalid-sitemap" };
              let draftId = parsed.data.draftId;
              const captured = await captureSiteVersion(
                transaction,
                {
                  siteId,
                  description,
                  fingerprint: snapshot.fingerprint,
                  settings,
                  createdAt: now,
                  previewGeneration: site.generation,
                },
                async (versionId) => {
                  draftId = await snapshot.promote(versionId, now);
                  if (await revokeDraftLink(transaction, siteId)) {
                    await recordSiteLinkRevocation(
                      transaction,
                      actor.accountId,
                      siteId,
                      now,
                    );
                  }
                },
                undefined,
                await readVersionLimit(transaction, actor.accountId),
              );
              if (!("version" in captured)) return captured;
              const { status, version } = captured;
              const previewUrl =
                version.previewRevoked ||
                version.previewGeneration !== site.generation
                  ? null
                  : `http://pr-${version.previewToken}.${site.label}.${addresses.suffix}`;
              return {
                status,
                versionId: version.id,
                number: version.number,
                draftId,
                previewUrl,
              };
            },
          );
        });
        if (name === "version_capture" || !("result" in capture))
          return capture;
        const retained = z
          .object({
            status: z.enum(["captured", "reused"]),
            versionId: z.uuid(),
          })
          .safeParse(capture.result);
        if (!retained.success) return capture;
        // The capture receipt exists before this transaction and gives retries a stable second key.
        const { versionId } = retained.data;
        const result = await draftMutation(
          { siteId, idempotencyKey: capture.operationId },
          async (manager) => {
            if (!(await authorizePublication(manager, siteId)))
              return { status: "not-found" };
            return publishVersion(manager, siteId, versionId);
          },
        );
        return { ...result, capture };
      }
      case "preview_link_revoke": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId, versionId } = parsed.data;
        return draftMutation(parsed.data, async (manager) => {
          if (!(await authorizeDraft(manager, siteId)))
            return { status: "not-found" };
          if (!(await revokePreview(manager, siteId, versionId))) {
            return { status: "no-link" };
          }
          await recordSiteLinkRevocation(
            manager,
            actor.accountId,
            siteId,
            new Date(),
          );
          return { status: "revoked" };
        });
      }
      case "draft_share":
      case "draft_link_revoke": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId } = parsed.data;
        return draftMutation(
          parsed.data,
          async (manager) => {
            const site = await lockDraftLinkSite(
              manager,
              actor.accountId,
              siteId,
            );
            if (!site) return { status: "not-found" };
            if (name === "draft_link_revoke") {
              if (!(await revokeDraftLink(manager, siteId))) {
                return { status: "no-link" };
              }
              await recordSiteLinkRevocation(
                manager,
                actor.accountId,
                siteId,
                new Date(),
              );
              return { status: "revoked" };
            }

            const draft = await readSiteDraft(manager, siteId);
            if (!draft || draft.revision === 0) return { status: "no-link" };
            const token = await ensureDraftLink(
              manager,
              siteId,
              draft.id,
              site.generation,
            );
            return {
              status: "shared",
              draftUrl: draftUrl(token, site.label, addresses.suffix),
            };
          },
          undefined,
          async (manager) =>
            (await lockActiveMcpCredential(manager, actor)) &&
            (await lockOwnedActiveSite(
              manager,
              actor.accountId,
              siteId,
              "pessimistic_write",
            )),
        );
      }
      case "upload_resume": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        if (!createTransfer) return { status: "unavailable" };
        return createTransfer(database.manager).resume(
          actor,
          parsed.data.siteId,
          parsed.data.uploadId,
        );
      }
      case "upload_commit": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        if (!createTransfer) return { status: "unavailable" };
        const command = parsed.data;
        return draftMutation(
          command,
          async (manager) => {
            await lockStorageCapacity(manager, actor.accountId, command.siteId);
            return createTransfer(manager).prepareCommit(
              actor,
              command.siteId,
              command.uploadId,
            );
          },
          (result) => result.status === "queued",
        );
      }
      case "upload_preflight": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const command = parsed.data;
        const { siteId, files, draftId, revision, leaseId, workSessionId } =
          command;
        return draftMutation(command, async (manager) => {
          const admission = new PostgresUploadAdmission(
            manager,
            inactivitySeconds,
            {
              readPolicy: readUploadPolicy,
              lockCapacity: lockStorageCapacity,
              authorize: (transaction, _actor, id) =>
                authorizeDraft(transaction, id),
            },
          );
          const result = await admission.admit(
            actor,
            siteId,
            { draftId, revision, leaseId, workSessionId },
            files,
          );
          if (result.status === "upload-limit")
            throw new McpRateLimited(result.retryAfter, 0);
          return result;
        });
      }
      case "draft_read": {
        const parsed = mcpSiteTools.draft_read.input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const { siteId, guard } = parsed.data;
        return guard
          ? drafts.touch(siteId, actor.tokenId, guard, "read", authorizeDraft)
          : drafts.read(siteId, authorizeDraft);
      }
      case "draft_lease_acquire": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const command = parsed.data;
        return draftMutation(command, async (manager) =>
          new PostgresDraftLeases(
            manager,
            await readContentLimit(
              manager,
              actor.accountId,
              "draftLeaseSeconds",
              inactivitySeconds,
            ),
          ).acquire(command.siteId, actor.tokenId, command, authorizeDraft),
        );
      }
      case "draft_lease_heartbeat":
      case "draft_lease_release": {
        const parsed = mcpSiteTools[name].input.safeParse(input);
        if (!parsed.success) return { status: "invalid-input" };
        const command = parsed.data;
        return draftMutation(command, (manager) =>
          new PostgresDraftLeases(manager, inactivitySeconds).touch(
            command.siteId,
            actor.tokenId,
            command,
            name === "draft_lease_heartbeat" ? "heartbeat" : "release",
            authorizeDraft,
          ),
        );
      }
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
          async (manager, input) => {
            const { siteId, uploadId } = queuedUploadSchema.parse(input);
            await lockStorageCapacity(manager, actor.accountId, siteId);
            return cancelUploadSession(
              manager,
              actor,
              siteId,
              uploadId,
              inactivitySeconds,
              authorizeDraft,
            );
          },
        );
        if (result.status === "cancelled") await notify(actor.accountId);
        return result;
      }
      default:
        return { status: "not-found" };
    }
  };
}
