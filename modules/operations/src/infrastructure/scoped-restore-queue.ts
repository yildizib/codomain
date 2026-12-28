import type { Redis } from "ioredis";

const prefix = "codomain:admin:scoped-restore-";
const slot = (preview: string) => `${prefix}slot:${preview}`;
const request = (preview: string) => `${prefix}request:${preview}`;
const progress = (requestId: string) => `${prefix}run:${requestId}`;
const liveSeconds = 30;
const pollMilliseconds = 1000;

interface ScopedRestoreRun {
  requestId: string;
  adminId: string;
}

// The slot exists only while one recovery Worker waits for this preview. The
// API takes it atomically, so a request is never queued without a Worker.
export async function offerScopedRestore(
  redis: Pick<Redis, "set" | "del">,
  preview: string,
) {
  const offered = await redis.set(
    slot(preview),
    "waiting",
    "EX",
    liveSeconds,
    "NX",
  );
  if (offered !== "OK") return false;
  await redis.del(request(preview));
  return true;
}

export async function submitScopedRestoreRequest(
  redis: Pick<Redis, "getdel" | "set">,
  preview: string,
  run: ScopedRestoreRun,
  serializedRequest: string,
) {
  if (!(await redis.getdel(slot(preview)))) return false;
  await setProgress(redis, run, "queued");
  await redis.set(request(preview), serializedRequest, "EX", liveSeconds);
  return true;
}

export async function awaitScopedRestoreRequest(
  redis: Pick<Redis, "getdel" | "del" | "expire">,
  preview: string,
  deadline: number,
) {
  // A request can still arrive shortly after the API has taken the slot.
  let closesAt: number | undefined;
  for (;;) {
    const queued = await redis.getdel(request(preview));
    if (queued) return queued;
    const now = Date.now();
    if (closesAt !== undefined) {
      if (now >= closesAt) return undefined;
    } else if (now >= deadline) {
      if (await redis.del(slot(preview))) return undefined;
      closesAt = now + liveSeconds * 1000;
    } else if (!(await redis.expire(slot(preview), liveSeconds))) {
      closesAt = now + liveSeconds * 1000;
    }
    await new Promise((resolve) => setTimeout(resolve, pollMilliseconds));
  }
}

function setProgress(
  redis: Pick<Redis, "set">,
  { requestId, adminId }: ScopedRestoreRun,
  state: "queued" | "running",
) {
  return redis.set(
    progress(requestId),
    `${state}:${adminId}`,
    "EX",
    liveSeconds,
  );
}

export async function markScopedRestoreRunning(
  redis: Pick<Redis, "set">,
  run: ScopedRestoreRun,
) {
  await setProgress(redis, run, "running");
}

export async function endScopedRestoreRun(
  redis: Pick<Redis, "del">,
  { requestId }: ScopedRestoreRun,
) {
  await redis.del(progress(requestId));
}

export async function readScopedRestoreRun(
  redis: Pick<Redis, "get">,
  { requestId, adminId }: ScopedRestoreRun,
) {
  const stored = await redis.get(progress(requestId));
  if (stored === `queued:${adminId}`) return "queued" as const;
  if (stored === `running:${adminId}`) return "running" as const;
  return undefined;
}
