import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { policyVersionsSchema } from "@codomain/contracts/account";
import {
  createSiteResultSchema,
  siteCatalogSchema,
  siteLifecycleResultSchema,
  type siteLifecycleSchema,
} from "@codomain/contracts/sites";
import { UnauthorizedException } from "@nestjs/common";
import {
  activateSmtpForSetup,
  communicationsPersistence,
  createAdminSmtpMail,
  createAdminSmtpSettingsCipher,
  PostgresSmtpSettings,
} from "@codomain/communications/composition";
import {
  contentPersistence,
  createEmptySiteDraft,
} from "@codomain/content/composition";
import { AllocateSite, ChangeSiteAddress } from "@codomain/sites";
import {
  PostgresSiteAllocation,
  PostgresSiteAddress,
  PostgresSiteTrash,
  PostgresSitePurge,
  listOwnedSites,
  sitesPersistence,
} from "@codomain/sites/composition";
import {
  lockSiteCapacity,
  readSiteAddressChangeLimit,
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
  panelRevocationsChannel,
  loginOtpSecurity,
  PostgresLoginChallenges,
  PostgresAdminBootstrap,
  PostgresAdminAccess,
  passwordIdentitySecurity,
  PostgresPasswordAccounts,
  PostgresSignInActivity,
  readIdentityRuntime,
  RedisAccountLinkLimiter,
  RedisAdminSessions,
  RedisGoogleRedirects,
  RedisLoginAdmissions,
  RedisPanelSessions,
  RedisPasswordAttempts,
  verifyPassword,
} from "@codomain/identity/composition";
import {
  createLocalDataSource,
  recordAdminAudit,
  recordCriticalIntent,
  recordSiteCreation,
  recordSiteActivity,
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

  const siteSuffix = z
    .hostname()
    .refine((host) => host.includes(".") && !isIP(host))
    .parse((env.CODOMAIN_SITE_SUFFIX || "codomain.test").toLowerCase());
  const deploymentLabels = env.CODOMAIN_RESERVED_SITE_LABELS
    ? env.CODOMAIN_RESERVED_SITE_LABELS.split(",").map((label) =>
        label.trim().toLowerCase(),
      )
    : [];
  const mandatoryLabels = new Set([
    "panel",
    ...z
      .array(
        z
          .string()
          .min(3)
          .max(32)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      )
      .parse(deploymentLabels),
  ]);
  const panelHostname = new URL(runtime.panelOrigin).hostname;
  if (panelHostname.endsWith(`.${siteSuffix}`)) {
    const label = panelHostname.slice(0, -(siteSuffix.length + 1));
    if (!label.includes(".")) mandatoryLabels.add(label);
  }
  const database = createLocalDataSource(env, [
    identityPersistence,
    communicationsPersistence,
    usagePersistence,
    sitesPersistence,
    contentPersistence,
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
      createDraft: createEmptySiteDraft,
      recordActivity: recordSiteCreation,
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
          const sites = new AllocateSite(
            new PostgresSiteAllocation(manager, sitePorts, mandatoryLabels),
          );
          const result = await sites.create(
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
            hostname: `${result.label}.${siteSuffix}`,
          };
        },
        createSiteResultSchema.parse,
      );
    const siteCatalog = async (accountId: string) =>
      siteCatalogSchema.parse(
        (await listOwnedSites(database.manager, accountId)).map((site) => ({
          ...site,
          hostname: `${site.label}.${siteSuffix}`,
          trashExpiresAt: site.trashExpiresAt?.toISOString() ?? null,
        })),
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
          const allocation = new PostgresSiteAllocation(
            manager,
            sitePorts,
            mandatoryLabels,
          );
          const result =
            input.action === "rename"
              ? await new ChangeSiteAddress(
                  new PostgresSiteAddress(
                    manager,
                    {
                      lockEligibleOwner: lockVerifiedSiteOwner,
                      addressChangeLimit: readSiteAddressChangeLimit,
                      availableLabels: (labels) =>
                        allocation.availableLabels(labels),
                    },
                    mandatoryLabels,
                  ),
                ).execute(owner, input.siteId, input.label)
              : input.action === "purge"
                ? await new PostgresSitePurge(manager, {
                    lockEligibleOwner: lockVerifiedSiteOwner,
                    recordPending: recordPendingSiteDeletion,
                  }).confirm(owner, input.siteId, input.confirmation)
                : await new PostgresSiteTrash(manager, {
                    lockCapacity: lockSiteCapacity,
                    lockEligibleOwner: lockVerifiedSiteOwner,
                    recordActivity: recordSiteActivity,
                  }).change(owner, input.siteId, input.action);
          if (result.status === "owner-ineligible")
            throw new UnauthorizedException();
          if ("label" in result)
            return siteLifecycleResultSchema.parse({
              ...result,
              hostname: `${result.label}.${siteSuffix}`,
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
    await subscriber.subscribe(panelRevocationsChannel, activityChannel);
    const sessions = new RedisPanelSessions(redis, runtime.key);
    const adminStore = new PostgresAdminBootstrap(
      database,
      recordAdminAudit,
      activateSmtpForSetup,
    );
    const adminAccessStore = new PostgresAdminAccess(
      database,
      recordAdminAudit,
    );
    const smtpSettings = new PostgresSmtpSettings(database);
    const adminMail = createAdminSmtpMail(runtime.key);
    const adminSmtp = createAdminSmtpSettingsCipher(runtime.key);
    const adminAccess = new AdminAccess(
      adminAccessStore,
      new RedisAdminSessions(redis),
      new RedisPasswordAttempts(
        redis,
        createHmac("sha256", runtime.key)
          .update("admin-password-attempt")
          .digest(),
      ),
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
    const adminBootstrap = new AdminBootstrap(
      adminStore,
      passwordIdentitySecurity,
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
    const challenges = new LoginChallenges(
      challengeStore,
      loginOtpSecurity(runtime.key),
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
          sessionLimit,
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
                channel === activityChannel && id === recipient,
            ),
            map(() => ({ id: randomUUID(), kind: "notifications.changed" })),
          ),
        ),
    };
    return {
      adminBootstrap,
      adminAccess,
      adminSetup,
      customerAccessOpen: () => adminAccessStore.customerAccessOpen(),
      createSite,
      mcpCredentialManagement: createMcpCredentialManagement(database),
      siteCatalog,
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
