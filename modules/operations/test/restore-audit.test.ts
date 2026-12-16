import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EntityManager } from "typeorm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  appendRestoreAudit,
  importRestoreAudit,
} from "../src/infrastructure/restore-audit";

vi.mock("../src/infrastructure/recovery-mount", () => ({
  withRecoveryNfsMount: (
    path: string,
    operation: (mounted: string) => Promise<unknown>,
  ) => operation(path),
}));

const event = {
  operation: "a".repeat(32),
  operator: "operator",
  source: "old-project",
  candidate: "new-project",
  point: "70b86131-6ff2-48e0-99d9-3ebc358143ef",
  step: "switch",
  result: "succeeded" as const,
};
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "codomain-restore-audit-"));
});
afterEach(async () => rm(root, { recursive: true, force: true }));

function fixture() {
  const query = {
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    orIgnore: vi.fn().mockReturnThis(),
    execute: vi.fn(),
  };
  const manager = {
    getRepository: () => ({ createQueryBuilder: () => query }),
  } as unknown as EntityManager;
  return { query, manager };
}

it("imports a durable event once by ID without inventing a different actor", async () => {
  const id = await appendRestoreAudit(root, event);
  const { manager, query } = fixture();
  await importRestoreAudit(manager, root, event.operation, event.candidate, [
    id,
    id,
  ]);
  expect(query.values).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({
      id,
      actor: event.operator,
      action: "recovery.switch.succeeded",
      occurredAt: expect.any(Date),
      details: expect.objectContaining({
        previous: event.source,
        next: event.candidate,
      }),
    }),
  ]);
  expect(query.orIgnore).toHaveBeenCalledOnce();
});

it("rejects mismatched operations, untrusted paths and non-directory audit destinations", async () => {
  const id = await appendRestoreAudit(root, event);
  const { manager, query } = fixture();
  await expect(
    importRestoreAudit(manager, root, "different", event.candidate, [id]),
  ).rejects.toThrow("does not match");
  await expect(
    importRestoreAudit(manager, root, event.operation, event.candidate, [
      "../other",
    ]),
  ).rejects.toThrow("Invalid restore audit identifier");
  expect(query.execute).not.toHaveBeenCalled();
  const log = join(root, "restore-log");
  await rm(log, { recursive: true });
  await symlink(root, log);
  await expect(appendRestoreAudit(root, event)).rejects.toThrow(
    "not a directory",
  );
});
