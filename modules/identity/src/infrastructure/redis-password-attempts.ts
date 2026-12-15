import { createHmac } from "node:crypto";
import type { Redis } from "ioredis";
import type { PasswordAttemptTracker } from "../application/panel-authentication.js";
import { passwordBackoffSeconds } from "../domain/password-account.js";

const backoff = [5, 6, 7, 8].map(passwordBackoffSeconds);
const clock = `
local time = redis.call("TIME")
local now = tonumber(time[1])
local retry = 0
`;
const readCooldown = `${clock}
for _, key in ipairs(KEYS) do
  local deadline = tonumber(redis.call("HGET", key, "deadline") or "0")
  retry = math.max(retry, deadline - now)
end
return retry
`;
const recordFailure = `${clock}
for index, key in ipairs(KEYS) do
  local count = redis.call("HINCRBY", key, "failures", 1)
  if count >= 5 then
    local wait = tonumber(ARGV[math.min(count - 4, #ARGV)])
    redis.call("HSET", key, "deadline", now + wait)
    retry = math.max(retry, wait)
  end
  if index == 1 then redis.call("EXPIRE", key, 1800) end
end
return retry
`;

export class RedisPasswordAttempts implements PasswordAttemptTracker {
  constructor(
    private readonly redis: Redis,
    private readonly key: Buffer,
  ) {
    if (key.length < 32)
      throw new Error(
        "Password throttling requires a private key of at least 256 bits.",
      );
  }

  retryAfter(ip: string, email: string | undefined): Promise<number> {
    return this.evaluate(readCooldown, this.keys(ip, email));
  }

  failed(ip: string, email: string | undefined): Promise<number> {
    return this.evaluate(recordFailure, this.keys(ip, email), backoff);
  }

  async succeeded(email: string): Promise<void> {
    await this.redis.del(this.keyFor("email", email));
  }

  private keys(ip: string, email: string | undefined): string[] {
    return [
      this.keyFor("ip", ip),
      ...(email ? [this.keyFor("email", email)] : []),
    ];
  }

  private keyFor(scope: "ip" | "email", value: string): string {
    const digest = createHmac("sha256", this.key)
      .update(`${scope}\0${value}`)
      .digest("hex");
    return `identity:password-attempt:${scope}:${digest}`;
  }

  private async evaluate(
    script: string,
    keys: string[],
    args: number[] = [],
  ): Promise<number> {
    const result: unknown = await this.redis.eval(
      script,
      keys.length,
      ...keys,
      ...args,
    );
    if (
      typeof result !== "number" ||
      !Number.isSafeInteger(result) ||
      result < 0
    ) {
      throw new Error("Invalid password throttle result.");
    }
    return result;
  }
}
