import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  changeOwnerDeletion,
  lockActiveMcpCredential,
  PostgresMcpCredentials,
} from "@codomain/identity/composition";
import {
  mcpSecurityProtectionPending,
  protectPendingMcpChanges,
  recordMcpSecurityChange,
} from "@codomain/operations/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const database = createWorkerDatabase(process.env);
const otherConnection = createWorkerDatabase(process.env);
await database.initialize();
try {
  await otherConnection.initialize();
  const owner = randomUUID();
  const other = randomUUID();
  const pending = randomUUID();
  const now = new Date();
  const accounts = database.getRepository("PasswordAccount");
  await accounts.insert(
    [owner, other, pending].map((id) => ({
      id,
      email: `${id}@example.test`,
      passwordHash: null,
      language: "en",
      termsVersion: "fixture",
      privacyVersion: "fixture",
      acceptedAt: now,
      verifiedAt: id === pending ? null : now,
      sessionVersion: 0,
      loginOtpEnabled: false,
    })),
  );
  const first = new PostgresMcpCredentials(database.manager);
  const second = new PostgresMcpCredentials(otherConnection.manager);
  await database
    .getRepository("McpCredentialLimit")
    .insert({ scope: owner, limit: 1 });
  const race = await Promise.all([
    first.issue(owner, "First", 90),
    second.issue(owner, "Second", null),
  ]);
  assert.deepEqual(race.map(({ status }) => status).sort(), [
    "issued",
    "limit",
  ]);
  const issued = race.find(({ status }) => status === "issued");
  assert.ok(issued?.status === "issued");
  const { id } = issued.credential;
  const row = await database
    .getRepository("McpCredential")
    .findOneByOrFail({ id });
  assert.match(row.digest, /^[a-f0-9]{64}$/);
  assert.notEqual(row.digest, issued.secret);
  assert.deepEqual(await second.authenticate(issued.secret), {
    accountId: owner,
    tokenId: id,
  });
  const changeDeletion = (
    action: "schedule" | "cancel",
    at: Date,
    sessionVersion = 0,
  ) =>
    otherConnection.transaction((manager) =>
      changeOwnerDeletion(
        manager,
        { id: owner, sessionVersion },
        action,
        () => at,
      ),
    );
  const dueAt = new Date(now.getTime() + 7 * 86_400_000);
  assert.deepEqual(await changeDeletion("schedule", now, 1), {
    status: "not-found",
  });
  assert.deepEqual(await changeDeletion("schedule", now), {
    status: "scheduled",
    dueAt,
    at: now,
  });
  assert.deepEqual(
    await changeDeletion("schedule", new Date(now.getTime() + 1)),
    {
      status: "already-pending",
      dueAt,
    },
  );
  assert.equal(await second.authenticate(issued.secret), undefined);
  assert.equal(
    await otherConnection.transaction((manager) =>
      lockActiveMcpCredential(manager, { accountId: owner, tokenId: id }),
    ),
    false,
  );
  assert.equal((await second.issue(owner, "Denied", 7)).status, "not-found");
  assert.deepEqual(await changeDeletion("cancel", dueAt), {
    status: "deadline-passed",
  });
  const justBeforeDeadline = new Date(dueAt.getTime() - 1);
  assert.deepEqual(await changeDeletion("cancel", justBeforeDeadline), {
    status: "cancelled",
    at: justBeforeDeadline,
  });
  assert.equal(
    (
      await second.change(
        other,
        { action: "revoke", id },
        recordMcpSecurityChange,
      )
    ).status,
    "not-found",
  );
  assert.deepEqual(await first.list(other), []);
  assert.equal((await first.issue(pending, "Denied", 7)).status, "not-found");
  await accounts.update(owner, {
    passwordHash: "fixture-change",
    sessionVersion: 1,
  });
  assert.ok(await second.authenticate(issued.secret));
  assert.equal(
    (
      await second.change(
        owner,
        { action: "deactivate", id },
        recordMcpSecurityChange,
      )
    ).status,
    "changed",
  );
  assert.equal(await first.authenticate(issued.secret), undefined);
  const replacement = await first.issue(owner, "Replacement", null);
  assert.equal(replacement.status, "issued");
  assert.equal(
    (
      await first.change(
        owner,
        { action: "reactivate", id },
        recordMcpSecurityChange,
      )
    ).status,
    "limit",
  );
  await database
    .getRepository("McpCredential")
    .update(replacement.credential.id, { expiresAt: new Date(0) });
  assert.equal(await second.authenticate(replacement.secret), undefined);
  assert.equal(
    (
      await first.change(
        owner,
        {
          action: "reactivate",
          id: replacement.credential.id,
        },
        recordMcpSecurityChange,
      )
    ).status,
    "expired",
  );
  assert.equal(
    (
      await second.change(
        owner,
        { action: "reactivate", id },
        recordMcpSecurityChange,
      )
    ).status,
    "changed",
  );
  assert.equal(
    (
      await first.change(
        owner,
        { action: "rename", id, name: "Renamed" },
        recordMcpSecurityChange,
      )
    ).status,
    "changed",
  );
  assert.equal(
    (
      await second.change(
        owner,
        { action: "revoke", id },
        recordMcpSecurityChange,
      )
    ).status,
    "changed",
  );
  assert.equal(await first.authenticate(issued.secret), undefined);
  assert.equal(
    (
      await first.change(
        owner,
        { action: "reactivate", id },
        recordMcpSecurityChange,
      )
    ).status,
    "not-found",
  );
  assert.deepEqual(
    (await second.list(owner)).map(({ state }) => state).sort(),
    ["expired", "revoked"],
  );
  assert.deepEqual(
    await mcpSecurityProtectionPending(database.manager, owner),
    new Set([id]),
  );
  const events = await database
    .getRepository("McpSecurityLedger")
    .find({ order: { sequence: "ASC" } });
  assert.deepEqual(
    events.map(({ state }) => state),
    ["inactive", "active", "revoked"],
  );
  const directory = await mkdtemp(join(tmpdir(), "codomain-mcp-recovery-"));
  try {
    await assert.rejects(
      protectPendingMcpChanges(database.manager, directory, async () => {
        throw new Error("Fixture unavailable");
      }),
      /Fixture unavailable/,
    );
    assert.equal(await first.authenticate(issued.secret), undefined);
    assert.deepEqual(
      await mcpSecurityProtectionPending(database.manager, owner),
      new Set([id]),
    );
    await Promise.all([
      protectPendingMcpChanges(
        database.manager,
        directory,
        async () => undefined,
      ),
      protectPendingMcpChanges(
        otherConnection.manager,
        directory,
        async () => undefined,
      ),
    ]);
    assert.deepEqual(
      await mcpSecurityProtectionPending(database.manager, owner),
      new Set(),
    );
    assert.equal((await readdir(directory)).length, 3);
    const payloads = await Promise.all(
      events.map(({ id: recordId }) =>
        readFile(join(directory, `mcp-security-${recordId}.json`), "utf8"),
      ),
    );
    for (const payload of payloads) {
      assert.ok(
        !payload.includes(issued.secret),
        "Independent recovery records must not contain credentials",
      );
      assert.ok(
        !payload.includes(owner),
        "Independent recovery records must not contain owner identifiers",
      );
    }
  } finally {
    await rm(directory, { recursive: true });
  }
  console.log(
    "PASS: MCP credential races, owner boundaries, hash-only storage, expiry, password independence, deactivation, reactivation and revocation",
  );
} finally {
  if (otherConnection.isInitialized) await otherConnection.destroy();
  await database.destroy();
}
