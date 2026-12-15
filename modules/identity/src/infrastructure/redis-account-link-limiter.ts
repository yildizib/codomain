import { createHmac } from "node:crypto";
import type { Redis } from "ioredis";
import type {
  AccountLinkRateAction,
  AccountLinkRateLimiter,
} from "../application/password-identity.js";

interface Limit {
  attempts: number;
  windowSeconds: number;
}

export interface AccountLinkLimits {
  register: { ip: Limit };
  "verify-email": { ip: Limit; email: Limit };
  "reset-password": { ip: Limit; email: Limit };
}

const admitAttempt = `
local retry = 0
for index, key in ipairs(KEYS) do
  local budget = tonumber(ARGV[index * 2 - 1])
  local window = tonumber(ARGV[index * 2])
  local count = tonumber(redis.call("GET", key) or "0")
  if count >= budget then
    local ttl = redis.call("TTL", key)
    if ttl < 0 then ttl = window end
    retry = math.max(retry, 1, ttl)
  end
end
if retry > 0 then return retry end
for index, key in ipairs(KEYS) do
  local count = redis.call("INCR", key)
  if count == 1 then redis.call("EXPIRE", key, ARGV[index * 2]) end
end
return 0
`;

export class RedisAccountLinkLimiter implements AccountLinkRateLimiter {
  constructor(
    private readonly redis: Redis,
    private readonly limits: AccountLinkLimits,
    private readonly key: Buffer,
  ) {
    if (key.length < 32)
      throw new Error(
        "Identity throttling requires a private key of at least 256 bits.",
      );
    for (const action of Object.values(limits)) {
      for (const limit of Object.values(action) as Limit[]) {
        if (
          !Number.isSafeInteger(limit.attempts) ||
          !Number.isSafeInteger(limit.windowSeconds) ||
          limit.attempts <= 0 ||
          limit.windowSeconds <= 0
        ) {
          throw new Error("Identity rate limits must be positive integers.");
        }
      }
    }
  }

  async admit(request: Parameters<AccountLinkRateLimiter["admit"]>[0]) {
    const ip = this.limits[request.action].ip;
    const keys = [this.counterKey(request.action, "ip", request.ip)];
    const args = [ip.attempts, ip.windowSeconds];
    if (request.action !== "register" && request.email) {
      const email = this.limits[request.action].email;
      keys.push(this.counterKey(request.action, "email", request.email));
      args.push(email.attempts, email.windowSeconds);
    }
    const retryAfter: unknown = await this.redis.eval(
      admitAttempt,
      keys.length,
      ...keys,
      ...args,
    );
    if (
      typeof retryAfter !== "number" ||
      !Number.isSafeInteger(retryAfter) ||
      retryAfter < 0
    ) {
      throw new Error("Invalid identity rate limit result.");
    }
    return retryAfter > 0
      ? ({ allowed: false, retryAfter } as const)
      : ({ allowed: true } as const);
  }

  private counterKey(
    action: AccountLinkRateAction,
    scope: "ip" | "email",
    value: string,
  ): string {
    const digest = createHmac("sha256", this.key)
      .update(`${scope}\0${value}`)
      .digest("hex");
    return `identity:attempt:${action}:${scope}:${digest}`;
  }
}
