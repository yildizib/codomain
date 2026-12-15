import { randomUUID } from "node:crypto";

interface RedisAdmission {
  eval(
    script: string,
    numberOfKeys: number,
    ...args: string[]
  ): Promise<unknown>;
  zrem(key: string, member: string): Promise<number>;
}

const admitScript = `
local time = redis.call("TIME")
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local retry = 0
local remaining = nil
for index, key in ipairs(KEYS) do
  local offset = 2 * index
  local limit = tonumber(ARGV[offset])
  local window = tonumber(ARGV[offset + 1])
  redis.call("ZREMRANGEBYSCORE", key, "-inf", now - window)
  local count = redis.call("ZCARD", key)
  remaining = math.min(remaining or limit, math.max(0, limit - count))
  if count >= limit then
    local expiration = redis.call("ZRANGE", key, count - limit, count - limit, "WITHSCORES")
    retry = math.max(retry, tonumber(expiration[2]) + window - now)
  end
end
if retry > 0 then return {0, math.ceil(retry / 1000), remaining} end
for index, key in ipairs(KEYS) do
  redis.call("ZADD", key, now, ARGV[1])
  redis.call("PEXPIRE", key, tonumber(ARGV[2 * index + 1]))
end
return {1, 0, remaining - 1}
`;

export class RedisMcpAdmission {
  constructor(private readonly redis: RedisAdmission) {}

  request(actor: { accountId: string; tokenId: string }) {
    const scope = `mcp:{${actor.accountId}}`;
    return this.admit(
      [`${scope}:requests`, `${scope}:token:${actor.tokenId}`],
      ["600", "60000", "300", "60000"],
    );
  }

  creation(accountId: string) {
    return this.admit([`mcp:{${accountId}}:creations`], ["10", "3600000"]);
  }

  async operation(accountId: string) {
    const key = `mcp:{${accountId}}:active`;
    const lease = randomUUID();
    const admitted = await this.admit([key], ["10", "120000"], lease);
    return admitted.allowed
      ? { ...admitted, release: () => this.redis.zrem(key, lease) }
      : admitted;
  }

  private async admit(keys: string[], limits: string[], id = randomUUID()) {
    const result = await this.redis.eval(
      admitScript,
      keys.length,
      ...keys,
      id,
      ...limits,
    );
    if (
      !Array.isArray(result) ||
      result.length !== 3 ||
      (result[0] !== 0 && result[0] !== 1) ||
      !Number.isSafeInteger(result[1]) ||
      !Number.isSafeInteger(result[2])
    ) {
      throw new Error("Invalid MCP admission response.");
    }
    const retryAfter: number = result[1];
    const remaining: number = result[2];
    return result[0] === 1
      ? { allowed: true as const, remaining }
      : { allowed: false as const, remaining, retryAfter };
  }
}
