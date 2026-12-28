import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import type { Redis } from "ioredis";
import type { ScopedRestoreAction } from "@codomain/contracts/admin";
import {
  findAdminAudit,
  readScopedRestoreRun,
  submitScopedRestoreRequest,
} from "@codomain/operations/composition";
import type { createWorkerDatabase } from "../src/database.js";

interface AuthorizedRestore {
  actor: { adminId: string; version: number; sessionDigest: string };
  authorizationId: string;
  requestId: string;
  command: ScopedRestoreAction;
}

// Runs the real recovery Worker and hands it one request through Redis, as the
// API does after it has verified the administrator, grant and preview.
export async function runScopedRestoreWorker(
  current: ReturnType<typeof createWorkerDatabase>,
  redis: Redis,
  state: string,
  storage: readonly string[],
  { actor, authorizationId, requestId, command }: AuthorizedRestore,
) {
  const worker = spawn(
    "node",
    [
      "apps/worker/dist/preview-scoped-restore.js",
      state,
      "/fixture-ledger",
      "/fixture-witness",
      "--serve",
      ...storage,
    ],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  let output = "";
  worker.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    output += chunk;
  });
  const exited = new Promise<number | null>((resolve, reject) => {
    worker.once("error", reject);
    worker.once("close", resolve);
  });
  worker.stdin.end(JSON.stringify(command.target));
  const { adminId, version, sessionDigest } = actor;
  const run = { requestId, adminId };
  const submit = () =>
    submitScopedRestoreRequest(
      redis,
      command.previewSha256,
      run,
      JSON.stringify({
        command,
        authorizationId,
        requestId,
        adminId,
        version,
        sessionDigest,
      }),
    );
  const deadline = Date.now() + 60_000;
  while (!(await submit())) {
    assert.ok(
      worker.exitCode === null && Date.now() < deadline,
      "The recovery Worker never waited for this preview.",
    );
    await sleep(100);
  }
  assert.equal(await submit(), false);
  const code = await exited;
  assert.equal(await readScopedRestoreRun(redis, run), undefined);
  const audit = await findAdminAudit(current.manager, requestId, adminId);
  const lines = output.trim().split("\n");
  assert.equal(JSON.parse(lines[0]!).previewSha256, command.previewSha256);
  return { code, audit, result: lines[1] && JSON.parse(lines[1]) };
}
