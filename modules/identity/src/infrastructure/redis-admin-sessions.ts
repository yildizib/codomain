import { createHash, randomBytes } from "node:crypto";
import type { Redis } from "ioredis";
import type {
  AdminSession,
  AdminSessions,
} from "../application/admin-access.js";

export const adminSessionLifetimeSeconds = 24 * 60 * 60;

function key(token: string) {
  const digest = createHash("sha256").update(token).digest("hex");
  return `identity:admin-session:${digest}`;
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
    const entry = await this.redis.get(key(token));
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
