import { createHash, randomBytes } from "node:crypto";
import type { Redis } from "ioredis";
import type {
  AdminSession,
  AdminSessions,
} from "../application/admin-access.js";

export const adminSessionLifetimeSeconds = 24 * 60 * 60;

export function adminSessionDigest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function digestKey(digest: string) {
  return `identity:admin-session:${digest}`;
}

function key(token: string) {
  return digestKey(adminSessionDigest(token));
}

export class RedisAdminSessions implements AdminSessions {
  constructor(private readonly redis: Redis) {}

  async issue({ adminId, version }: AdminSession): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    const result = await this.redis.set(
      key(token),
      `${adminId}:${version}`,
      "EX",
      adminSessionLifetimeSeconds,
      "NX",
    );
    if (result !== "OK")
      throw new Error("Unable to issue administrator session.");
    return token;
  }

  async read(token: string): Promise<AdminSession | undefined> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined;
    return this.readByDigest(adminSessionDigest(token));
  }

  // The recovery Worker rechecks a session without ever receiving its token.
  async readByDigest(digest: string): Promise<AdminSession | undefined> {
    if (!/^[a-f0-9]{64}$/.test(digest)) return undefined;
    const entry = await this.redis.get(digestKey(digest));
    if (!entry) return undefined;
    const [adminId, version = "0"] = entry.split(":");
    if (!adminId || !/^[0-9]+$/.test(version)) return undefined;
    const generation = Number(version);
    return Number.isSafeInteger(generation)
      ? { adminId, version: generation }
      : undefined;
  }

  async revoke(token: string): Promise<void> {
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) await this.redis.del(key(token));
  }
}
