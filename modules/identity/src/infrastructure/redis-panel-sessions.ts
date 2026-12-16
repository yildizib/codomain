import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { Redis } from "ioredis";
import type {
  PanelSessionRecord,
  PanelSessions,
} from "../application/panel-authentication.js";
import {
  RedisPanelSessionIndex,
  type IndexedPanelSession,
} from "./redis-panel-session-index.js";

export const panelSessionLifetimeSeconds = 24 * 60 * 60;
const rememberedSessionLifetimeSeconds = 30 * panelSessionLifetimeSeconds;
export const panelRevocationsChannel = "identity:panel-revocations";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const sessionPrefix = "identity:panel-session:";
const recordActivity = `
local value = redis.call("GET", KEYS[1])
if not value then return 0 end
local session = cjson.decode(value)
session.lastActivityAt = tonumber(ARGV[1])
redis.call("SET", KEYS[1], cjson.encode(session), "KEEPTTL", "XX")
return 1
`;

function secret(): string {
  return randomBytes(32).toString("base64url");
}

function digest(value: string): string {
  return createHash("sha256").update(value, "ascii").digest("hex");
}

function sessionKey(token: string): string {
  return `${sessionPrefix}${digest(token)}`;
}

function isPanelSession(value: unknown): value is PanelSessionRecord {
  return (
    !!value &&
    typeof value === "object" &&
    "accountId" in value &&
    typeof value.accountId === "string" &&
    "sessionVersion" in value &&
    typeof value.sessionVersion === "number" &&
    Number.isSafeInteger(value.sessionVersion) &&
    value.sessionVersion >= 0 &&
    "csrfDigest" in value &&
    typeof value.csrfDigest === "string" &&
    digestPattern.test(value.csrfDigest) &&
    "expiresAt" in value &&
    typeof value.expiresAt === "number" &&
    Number.isSafeInteger(value.expiresAt)
  );
}

export class RedisPanelSessions implements PanelSessions {
  private readonly index: RedisPanelSessionIndex;

  constructor(
    private readonly redis: Redis,
    private readonly key: Buffer,
    private readonly now: () => number = Date.now,
  ) {
    this.index = new RedisPanelSessionIndex(redis, panelRevocationsChannel);
  }

  async issueManaged(
    accountId: string,
    sessionVersion: number,
    details: {
      remember: boolean;
      device: string;
      browser: string;
      ip: string;
      method?: "password" | "google";
    },
    limit: number,
    replacement?: string,
  ) {
    const token = secret();
    const key = sessionKey(token);
    const csrfToken = this.csrfToken(token);
    const lifetime = details.remember
      ? rememberedSessionLifetimeSeconds
      : panelSessionLifetimeSeconds;
    const now = this.now();
    const session: PanelSessionRecord = {
      accountId,
      sessionVersion,
      csrfDigest: digest(csrfToken),
      expiresAt: now + lifetime * 1000,
      lastActivityAt: now,
      authenticatedAt: now,
      ...(details.method && { authenticationMethod: details.method }),
      device: details.device,
      browser: details.browser,
      ip: details.ip,
    };
    const replace =
      replacement && digestPattern.test(replacement)
        ? `${sessionPrefix}${replacement}`
        : undefined;
    const active = await this.index.admit(
      key,
      session,
      lifetime,
      limit,
      replace,
    );
    return active
      ? ({ status: "session-limit", sessions: this.summaries(active) } as const)
      : ({ status: "issued", token, csrfToken, lifetime } as const);
  }

  async list(accountId: string, version: number) {
    return this.summaries(await this.index.list(accountId, version));
  }

  async revokeById(accountId: string, id: string) {
    return (
      digestPattern.test(id) &&
      this.index.revoke(accountId, `${sessionPrefix}${id}`)
    );
  }

  private summaries(rows: IndexedPanelSession[]) {
    return rows.map(({ key, session }) => ({
      id: key.slice(sessionPrefix.length),
      expiresAt: session.expiresAt,
      lastActivityAt:
        session.lastActivityAt ??
        session.expiresAt - panelSessionLifetimeSeconds * 1000,
      device: session.device ?? null,
      browser: session.browser ?? null,
      ip: session.ip ?? null,
    }));
  }

  async indexExistingSessions() {
    let cursor = "0";
    do {
      const [next, keys] = await this.redis.scan(
        cursor,
        "MATCH",
        `${sessionPrefix}*`,
        "COUNT",
        100,
      );
      for (const key of keys) {
        const value = await this.redis.get(key);
        if (value === null) continue;
        const session: unknown = JSON.parse(value);
        if (!isPanelSession(session))
          throw new Error("Invalid panel session record.");
        if (session.expiresAt > this.now())
          await this.index.import(key, session);
      }
      cursor = next;
    } while (cursor !== "0");
  }

  async read(token: string): Promise<PanelSessionRecord | undefined> {
    if (!tokenPattern.test(token)) return;
    const stored = await this.redis.get(sessionKey(token));
    if (stored === null) return;
    const parsed: unknown = JSON.parse(stored);
    if (!isPanelSession(parsed))
      throw new Error("Invalid panel session record.");
    if (parsed.expiresAt > this.now()) return parsed;
  }

  async touch(token: string, session: PanelSessionRecord) {
    const now = this.now();
    if (now - (session.lastActivityAt ?? 0) < 60_000) return;
    await this.redis.eval(recordActivity, 1, sessionKey(token), now);
  }

  matchesCsrf(session: PanelSessionRecord, csrfToken: string): boolean {
    if (!tokenPattern.test(csrfToken)) return false;
    return timingSafeEqual(
      Buffer.from(session.csrfDigest, "hex"),
      Buffer.from(digest(csrfToken), "hex"),
    );
  }

  csrfToken(token: string): string {
    return createHmac("sha256", this.key)
      .update(`panel-csrf\0${token}`)
      .digest("base64url");
  }

  revocationKey(token: string): string {
    return sessionKey(token);
  }

  async invalidateAccount(accountId: string): Promise<void> {
    await this.redis.publish(panelRevocationsChannel, `account:${accountId}`);
  }

  async revoke(token: string): Promise<void> {
    if (!tokenPattern.test(token)) return;
    const key = sessionKey(token);
    const result = await this.redis
      .multi()
      .del(key)
      .publish(panelRevocationsChannel, key)
      .exec();
    if (!result || result.some(([error]) => error))
      throw new Error("Panel session revocation failed.");
  }
}
