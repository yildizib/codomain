import { createHash, randomBytes } from "node:crypto";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { LoginAdmissions } from "../application/customer-login.js";
import type { LoginDetails } from "../application/login-challenges.js";

const admission = z.strictObject({
  accountId: z.uuid(),
  credentialVersion: z.int().nonnegative(),
  remember: z.boolean(),
  method: z.enum(["password", "google"]),
  ip: z.string(),
  browser: z.string(),
  device: z.string(),
  deviceKey: z.string().regex(/^[a-f0-9]{64}$/),
});

function key(token: string) {
  return `identity:login-admission:${createHash("sha256").update(token).digest("hex")}`;
}

export class RedisLoginAdmissions implements LoginAdmissions {
  constructor(private readonly redis: Redis) {}

  async save(details: LoginDetails): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    const result = await this.redis.set(
      key(token),
      JSON.stringify(details),
      "EX",
      300,
      "NX",
    );
    if (result !== "OK")
      throw new Error("Unable to reserve panel session admission.");
    return token;
  }

  async take(token: string): Promise<LoginDetails | undefined> {
    if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) return undefined;
    const value = await this.redis.getdel(key(token));
    return value === null
      ? undefined
      : admission.parse(JSON.parse(value) as unknown);
  }

  async read(token: string): Promise<LoginDetails | undefined> {
    if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) return undefined;
    const value = await this.redis.get(key(token));
    return value === null
      ? undefined
      : admission.parse(JSON.parse(value) as unknown);
  }
}
