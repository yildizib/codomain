import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { policyVersionsSchema } from "@codomain/contracts/account";
import { PanelAuthentication, PasswordIdentity } from "@codomain/identity";
import {
  createAccountLinkCipher,
  identityPersistence,
  panelRevocationsChannel,
  passwordIdentitySecurity,
  PostgresPasswordAccounts,
  readIdentityRuntime,
  RedisAccountLinkLimiter,
  RedisPanelSessions,
  RedisPasswordAttempts,
  verifyPassword,
} from "@codomain/identity/composition";
import {
  createLocalDataSource,
  recordCriticalIntent,
} from "@codomain/operations/composition";
import { Redis } from "ioredis";
import { concat, NEVER, of } from "rxjs";
import { z } from "zod";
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

function revocationWatcher(subscriber: Redis) {
  const active = new Map<string, Set<AbortController>>();
  subscriber.on("message", (_channel, key) => {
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

  const database = createLocalDataSource(env, [identityPersistence]);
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
    await subscriber.subscribe(panelRevocationsChannel);
    const sessions = new RedisPanelSessions(redis, runtime.key);
    const cipher = createAccountLinkCipher(runtime.key);
    const accounts = new PostgresPasswordAccounts(
      database,
      cipher.seal,
      recordCriticalIntent,
    );
    const identity = new PasswordIdentity(
      accounts,
      passwordIdentitySecurity,
      new RedisAccountLinkLimiter(redis, limits, runtime.key),
      policies,
      () => new Date(),
    );
    const authentication = new PanelAuthentication(
      accounts,
      new RedisPasswordAttempts(redis, runtime.key),
      sessions,
      verifyPassword,
    );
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
      eventsFor: () => concat(of({ id: randomUUID(), kind: "refresh" }), NEVER),
    };
    return {
      panelOrigin: runtime.panelOrigin,
      trustedProxy,
      policies,
      sessions,
      identity,
      authentication,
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
