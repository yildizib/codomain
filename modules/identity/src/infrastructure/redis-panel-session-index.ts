import type { Redis } from "ioredis";
import type { PanelSessionRecord } from "../application/panel-authentication.js";

const activeSessions = `
local active = {}
for _, key in ipairs(redis.call("ZRANGE", KEYS[1], 0, -1)) do
  local value = redis.call("GET", key)
  local session = value and cjson.decode(value)
  if session and session.sessionVersion == tonumber(ARGV[1]) then
    table.insert(active, {key = key, session = session})
  else
    redis.call("ZREM", KEYS[1], key)
  end
end
`;

const listSessions = `${activeSessions}
return cjson.encode(active)
`;

const admitSession = `${activeSessions}
local limit = tonumber(ARGV[2])
local replace = ARGV[3]
if #active >= limit then
  local selected = false
  if #active == limit and replace ~= "" then
    for _, entry in ipairs(active) do
      if entry.key == replace then selected = true end
    end
  end
  if not selected then return cjson.encode(active) end
else
  replace = ""
end
if not redis.call("SET", KEYS[2], ARGV[4], "EX", ARGV[5], "NX") then
  return false
end
redis.call("ZADD", KEYS[1], ARGV[6], KEYS[2])
redis.call("EXPIRE", KEYS[1], ARGV[7])
if replace ~= "" then
  redis.call("ZREM", KEYS[1], replace)
  redis.call("DEL", replace)
  redis.call("PUBLISH", ARGV[8], replace)
end
return ""
`;

const revokeSession = `
if not redis.call("ZSCORE", KEYS[1], KEYS[2]) then return 0 end
redis.call("ZREM", KEYS[1], KEYS[2])
local revoked = redis.call("DEL", KEYS[2])
if revoked == 1 then redis.call("PUBLISH", ARGV[1], KEYS[2]) end
return revoked
`;

const importSession = `
if redis.call("EXISTS", KEYS[2]) ~= 1 then return 0 end
redis.call("ZADD", KEYS[1], ARGV[1], KEYS[2])
redis.call("EXPIRE", KEYS[1], ARGV[2])
return 1
`;

export interface IndexedPanelSession {
  key: string;
  session: PanelSessionRecord;
}

const indexLifetimeSeconds = 30 * 86_400;

function indexKey(accountId: string) {
  return `identity:panel-sessions:${accountId}`;
}

function readRows(result: unknown): IndexedPanelSession[] {
  if (typeof result !== "string")
    throw new Error("Invalid panel session index result.");
  const rows: unknown = JSON.parse(result);
  // Redis's Lua JSON encoder represents an empty table as an object.
  if (rows && typeof rows === "object" && Object.keys(rows).length === 0)
    return [];
  if (!Array.isArray(rows))
    throw new Error("Invalid panel session index records.");
  return rows;
}

export class RedisPanelSessionIndex {
  constructor(
    private readonly redis: Redis,
    private readonly channel: string,
  ) {}

  async admit(
    key: string,
    session: PanelSessionRecord,
    lifetimeSeconds: number,
    limit: number,
    replacement: string | undefined,
  ): Promise<IndexedPanelSession[] | undefined> {
    const result: unknown = await this.redis.eval(
      admitSession,
      2,
      indexKey(session.accountId),
      key,
      session.sessionVersion,
      limit,
      replacement ?? "",
      JSON.stringify(session),
      lifetimeSeconds,
      session.expiresAt,
      indexLifetimeSeconds,
      this.channel,
    );
    return result === "" ? undefined : readRows(result);
  }

  async list(
    accountId: string,
    credentialVersion: number,
  ): Promise<IndexedPanelSession[]> {
    const result: unknown = await this.redis.eval(
      listSessions,
      1,
      indexKey(accountId),
      credentialVersion,
    );
    return readRows(result);
  }

  async revoke(accountId: string, key: string) {
    return (
      (await this.redis.eval(
        revokeSession,
        2,
        indexKey(accountId),
        key,
        this.channel,
      )) === 1
    );
  }

  async import(key: string, session: PanelSessionRecord) {
    await this.redis.eval(
      importSession,
      2,
      indexKey(session.accountId),
      key,
      session.expiresAt,
      indexLifetimeSeconds,
    );
  }
}
