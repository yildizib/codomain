import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EntityManager } from "typeorm";
import { adminAudit } from "./admin-audit.js";
import { withRecoveryNfsMount } from "./recovery-mount.js";
import { appendRecoveryFile } from "./site-deletion-ledger.js";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function importRestoreAudit(
  manager: EntityManager,
  directory: string,
  operation: string,
  candidate: string,
  ids: readonly string[],
) {
  return withRecoveryNfsMount(directory, async (mounted) => {
    const log = join(mounted, "restore-log");
    if (!(await lstat(log)).isDirectory()) {
      throw new Error("The independent restore log is not a directory.");
    }
    const entries = [];
    for (const id of new Set(ids)) {
      if (!uuid.test(id)) throw new Error("Invalid restore audit identifier.");
      const path = join(log, `${id}.json`);
      if (!(await lstat(path)).isFile())
        throw new Error("Invalid restore audit record.");
      const value: unknown = JSON.parse(await readFile(path, "utf8"));
      if (!value || typeof value !== "object")
        throw new Error("Invalid restore audit record.");
      const event = value as Record<string, unknown>;
      if (
        event.id !== id ||
        event.operation !== operation ||
        event.candidate !== candidate ||
        typeof event.operator !== "string" ||
        typeof event.source !== "string" ||
        typeof event.point !== "string" ||
        !uuid.test(event.point) ||
        typeof event.step !== "string" ||
        typeof event.at !== "string" ||
        (event.result !== "started" &&
          event.result !== "succeeded" &&
          event.result !== "failed")
      ) {
        throw new Error("Restore audit does not match this operation.");
      }
      const occurredAt = new Date(event.at);
      if (!Number.isFinite(occurredAt.getTime()))
        throw new Error("Invalid restore audit time.");
      entries.push({
        id,
        actor: event.operator,
        action: `recovery.${event.step}.${event.result}`,
        outcome:
          event.result === "failed"
            ? ("failed" as const)
            : ("succeeded" as const),
        occurredAt,
        details: {
          scope: "platform" as const,
          previous: event.source,
          next: candidate,
          reason: `Restore ${operation} from point ${event.point}`,
        },
      });
    }
    if (entries.length) {
      await manager
        .getRepository(adminAudit)
        .createQueryBuilder()
        .insert()
        .values(entries)
        .orIgnore()
        .execute();
    }
  });
}

export function appendRestoreAudit(
  directory: string,
  event: {
    operation: string;
    operator: string;
    source: string;
    candidate: string;
    point: string;
    step: string;
    result: "started" | "succeeded" | "failed";
  },
) {
  return withRecoveryNfsMount(directory, async (mounted) => {
    const log = join(mounted, "restore-log");
    await mkdir(log, { recursive: true, mode: 0o700 });
    if (!(await lstat(log)).isDirectory()) {
      throw new Error("The independent restore log is not a directory.");
    }
    const id = randomUUID();
    await appendRecoveryFile(log, `${id}.json`, {
      ...event,
      id,
      at: new Date().toISOString(),
    });
    const root = await open(mounted, "r");
    try {
      await root.sync();
    } finally {
      await root.close();
    }
    return id;
  });
}
