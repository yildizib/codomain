import { createHash, randomBytes } from "node:crypto";
import type { Redis } from "ioredis";
import type { AdminSessions } from "../application/admin-access.js";

export const adminSessionLifetimeSeconds = 24 * 60 * 60;

function key(token: string) {
  const digest = createHash("sha256").update(token).digest("hex");
  return `identity:admin-session:${digest}`;
}

export class RedisAdminSessions implements AdminSessions {
  constructor(private readonly redis: Redis) {}

  async issue(adminId: string): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    const result = await this.redis.set(
      key(token),
      adminId,
      "EX",
      adminSessionLifetimeSeconds,
      "NX",
    );
    if (result !== "OK")
      throw new Error("Unable to issue administrator session.");
    return token;
  }

  async read(token: string): Promise<string | undefined> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined;
    return (await this.redis.get(key(token))) ?? undefined;
  }

  async revoke(token: string): Promise<void> {
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) await this.redis.del(key(token));
  }
}
