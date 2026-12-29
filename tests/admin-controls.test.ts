import { expect, it, vi } from "vitest";
import {
  applyAdminAction,
  serializeAdminAction,
} from "../apps/api/src/admin-actions";
import { changeAdminLimit } from "../apps/api/src/admin-limits";
import { changeAdminExportRestriction } from "../apps/api/src/admin-export-restriction";
import { readPanelSessionLimit } from "../modules/identity/src/infrastructure/panel-session-limit";
import { readUploadPolicy } from "../modules/content/src/infrastructure/upload-policy";
import { readVersionLimit } from "../modules/publishing/src/infrastructure/version-limit";
import { consumeScopedRestoreAuthorization } from "../modules/operations/src/infrastructure/scoped-restore-authorization";

const stubs = vi.hoisted(() => ({
  actor: vi.fn().mockResolvedValue({ id: "admin" }),
  audit: vi.fn(),
  intent: vi.fn(),
  recovery: vi.fn(),
  revokeLease: vi.fn(),
}));

vi.mock("../modules/identity/dist/composition.js", async () => ({
  ...(await import("../modules/identity/src/infrastructure/customer-emergency")),
  ...(await import("../modules/identity/src/infrastructure/mcp-credential")),
  ...(await import("../modules/identity/src/infrastructure/site-owner")),
  ...(await import("../modules/identity/src/infrastructure/panel-session-limit")),
  lockActiveAdmin: stubs.actor,
}));
vi.mock("../modules/sites/dist/composition.js", async () => ({
  ...(await import("../modules/sites/src/infrastructure/site-schema")),
  takeOwnedSitesOffline: async () => [],
}));
vi.mock("../modules/usage/dist/composition.js", async () => ({
  ...(await import("../modules/usage/src/infrastructure/site-capacity")),
  ...(await import("../modules/usage/src/infrastructure/site-address-limit")),
  ...(await import("../modules/usage/src/infrastructure/storage-capacity")),
  ...(await import("../modules/usage/src/infrastructure/traffic-accounting")),
  ...(await import("../modules/usage/src/infrastructure/mcp-admission-policy")),
}));
vi.mock("../modules/operations/dist/composition.js", async () => ({
  ...(await import("../modules/operations/src/infrastructure/scoped-restore-authorization")),
  ...(await import("../modules/operations/src/infrastructure/owner-export-policy")),
  ...(await import("../modules/operations/src/infrastructure/owner-export")),
  recordAdminAudit: stubs.audit,
  recordCriticalIntent: stubs.intent,
  recordMcpSecurityChange: stubs.recovery,
  recordOwnerDeletionChange: stubs.recovery,
  recordSuspensionChange: stubs.recovery,
}));
vi.mock(
  "../modules/communications/dist/composition.js",
  () =>
    import("../modules/communications/src/infrastructure/customer-notification-inbox"),
);
vi.mock("../modules/content/dist/composition.js", async () => ({
  ...(await import("../modules/content/src/infrastructure/upload-policy")),
  invalidateTokenDraftLeases: stubs.revokeLease,
  discardSiteDraftLease: vi.fn(),
}));
vi.mock(
  "../modules/publishing/dist/composition.js",
  () => import("../modules/publishing/src/infrastructure/version-limit"),
);

function fixture() {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const tokenId = crypto.randomUUID();
  const actor = { adminId: crypto.randomUUID(), version: 0, token: "fixture" };
  const owner = {
    id: accountId,
    sessionVersion: 0,
    passwordHash: "fixture",
    verifiedAt: new Date(),
    deletionDueAt: null,
    administratorDeletion: false,
  };
  const site = {
    id: siteId,
    accountId,
    administratorDeletionDueAt: null as Date | null,
  };
  const token = { id: tokenId, accountId, state: "active" };
  const insertNotice = vi.fn();
  const query = {
    insert: vi.fn().mockReturnThis(),
    values: insertNotice.mockReturnThis(),
    orIgnore: vi.fn().mockReturnThis(),
    returning: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue({ raw: [{ id: "notice" }] }),
  };
  const upsert = vi.fn();
  const drop = vi.fn().mockResolvedValue({ affected: 1 });
  const insert = vi.fn();
  const update = vi.fn();
  const settings = {
    upsert,
    delete: drop,
    insert,
    update,
    findOne: async () => null,
    findOneBy: async () => null,
  };
  const repositories: Record<string, object> = {
    PasswordAccount: {
      find: vi.fn().mockResolvedValue([owner]),
      findOne: ({ where }: { where: { id: string } }) =>
        where.id === accountId ? owner : null,
      existsBy: ({ id }: { id: string }) => id === accountId,
      update: async (_id: string, changes: object) =>
        Object.assign(owner, changes),
    },
    Site: {
      findOne: ({ where }: { where: { id: string; accountId: string } }) =>
        where.id === siteId && where.accountId === accountId ? site : null,
      update: async (_id: string, changes: object) =>
        Object.assign(site, changes),
    },
    McpCredential: {
      find: () => (token.state === "revoked" ? [] : [token]),
      update: async (_where: object, changes: object) =>
        Object.assign(token, changes),
    },
    CustomerNotification: { createQueryBuilder: () => query },
    NotificationRetention: { findOneBy: async () => null },
    SiteCapacity: {
      ...settings,
      findOneOrFail: async () => ({ allocated: 1 }),
    },
    PanelSessionLimit: {
      ...settings,
      findBy: async () => [
        { scope: "default", limit: 4 },
        { scope: accountId, limit: 2 },
      ],
    },
    UploadPolicy: {
      ...settings,
      findBy: async () => [
        { scope: "default", resource: "fileBytes", value: 100_000 },
        { scope: accountId, resource: "fileBytes", value: 50_000 },
        { scope: "default", resource: "processingSeconds", value: 10 },
      ],
    },
    VersionLimit: {
      ...settings,
      findBy: async () => [
        { scope: "default", value: 30 },
        { scope: accountId, value: 12 },
      ],
    },
  };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      repositories[options.name] ?? settings,
  } as unknown as Parameters<typeof applyAdminAction>[0];
  const database = {
    transaction: (run: (transaction: typeof manager) => unknown) =>
      run(manager),
  } as unknown as Parameters<typeof changeAdminLimit>[0];
  return {
    accountId,
    siteId,
    tokenId,
    actor,
    owner,
    site,
    token,
    insertNotice,
    upsert,
    update,
    insert,
    drop,
    manager,
    database,
  };
}

it("invalidates only affected archives and audits the administrator who changed the restriction", async () => {
  const f = fixture();
  const change = (
    command: Parameters<typeof changeAdminExportRestriction>[2],
  ) => changeAdminExportRestriction(f.database, f.actor, command);
  const command = {
    accountId: f.accountId,
    siteId: f.siteId,
    reason: "Fixture reason",
    action: "restrict",
  } as const;
  stubs.actor.mockResolvedValueOnce(null);
  expect(await change(command)).toBe("unauthorized");
  expect(await change({ ...command, accountId: crypto.randomUUID() })).toBe(
    "not-found",
  );
  expect(await change({ ...command, siteId: crypto.randomUUID() })).toBe(
    "not-found",
  );
  expect(f.upsert).not.toHaveBeenCalled();
  expect(await change(command)).toBe("accepted");
  expect(f.update).toHaveBeenLastCalledWith(
    expect.arrayContaining([
      expect.objectContaining({ accountId: f.accountId, status: "ready" }),
    ]),
    { status: "queued", readyMailId: null },
  );
  expect(stubs.audit).toHaveBeenLastCalledWith(
    f.manager,
    expect.objectContaining({
      actor: f.actor.adminId,
      action: "export.restriction.restrict",
      details: {
        accountId: f.accountId,
        siteId: f.siteId,
        scope: "site",
        reason: "Fixture reason",
        previous: "clear",
        next: "restricted",
      },
    }),
  );
  expect(
    await change({
      accountId: f.accountId,
      reason: command.reason,
      action: "restrict",
    }),
  ).toBe("accepted");
  expect(f.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ accountId: f.accountId }),
    { status: "expired", readyMailId: null },
  );
  expect(await change({ ...command, action: "lift" })).toBe("accepted");
  expect(stubs.audit).toHaveBeenLastCalledWith(
    f.manager,
    expect.objectContaining({
      action: "export.restriction.lift",
      details: expect.objectContaining({ previous: "clear", next: "clear" }),
    }),
  );
});

it("changes emergency session and token state independently and issues exact-scoped restore approvals", async () => {
  const f = fixture();
  const target = { scope: "account" as const, accountId: f.accountId };
  const reason = "Verify fixture restriction";
  const execute = (command: Parameters<typeof applyAdminAction>[2]) =>
    applyAdminAction(f.manager, f.actor, command);
  expect(
    await execute({
      kind: "end-sessions",
      target,
      requirePasswordRenewal: true,
      reason,
    }),
  ).toBe("changed");
  expect(f.owner).toMatchObject({
    sessionVersion: 1,
    passwordRenewalRequired: true,
  });
  expect(f.token.state).toBe("active");
  expect(
    await execute({
      kind: "revoke-mcp",
      target: { scope: "platform" },
      reason,
    }),
  ).toBe("changed");
  expect(f.token.state).toBe("revoked");
  expect(f.owner.sessionVersion).toBe(1);
  expect(stubs.revokeLease).toHaveBeenCalledWith(f.manager, f.tokenId);
  expect(
    await execute({
      kind: "revoke-mcp",
      target: { scope: "account", accountId: crypto.randomUUID() },
      reason,
    }),
  ).toBe("not-found");
  expect(f.insertNotice).toHaveBeenCalledWith(
    expect.objectContaining({
      administrativeKind: "password-renewal-required",
    }),
  );
  expect(f.insertNotice).toHaveBeenCalledWith(
    expect.objectContaining({ administrativeKind: "mcp-tokens-revoked" }),
  );
  const command = {
    kind: "scoped-restore" as const,
    target,
    backupManifestSha256: "a".repeat(64),
    previewSha256: "b".repeat(64),
    reason,
  };
  expect(await execute(command)).toBe("conflict");
  const previewExpiry = new Date(Date.now() + 60_000);
  const grant = await applyAdminAction(
    f.manager,
    f.actor,
    command,
    previewExpiry.toISOString(),
  );
  expect(grant).toMatchObject({
    id: expect.any(String),
    expiresAt: expect.any(Date),
  });
  if (typeof grant !== "object") throw new Error("Expected scoped grant.");
  expect(grant.expiresAt).toEqual(previewExpiry);
  const sessionDigest = "d".repeat(64);
  const consume = () =>
    consumeScopedRestoreAuthorization(
      f.manager,
      { ...f.actor, sessionDigest },
      grant.id,
      serializeAdminAction(command),
      new Date(),
    );
  expect(await consume()).toBe(true);
  f.drop.mockResolvedValueOnce({ affected: 0 });
  expect(await consume()).toBe(false);
  expect(f.drop).toHaveBeenLastCalledWith(
    expect.objectContaining({
      id: grant.id,
      adminId: f.actor.adminId,
      sessionDigest,
      commandDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
    }),
  );
});

it("keeps administrator site deletion separate from owner restrictions and refuses missing or overdue targets", async () => {
  const f = fixture();
  const command = {
    kind: "site-deletion" as const,
    action: "schedule" as const,
    accountId: f.accountId,
    siteId: f.siteId,
    reason: "Verify fixture deletion",
  };
  expect(
    await applyAdminAction(f.manager, f.actor, {
      ...command,
      siteId: crypto.randomUUID(),
    }),
  ).toBe("not-found");
  expect(await applyAdminAction(f.manager, f.actor, command)).toBe("changed");
  expect(f.site.administratorDeletionDueAt?.getTime()).toBeGreaterThan(
    Date.now() + 6 * 86_400_000,
  );
  expect(await applyAdminAction(f.manager, f.actor, command)).toBe("conflict");
  expect(
    await applyAdminAction(f.manager, f.actor, {
      ...command,
      action: "cancel",
    }),
  ).toBe("changed");
  expect(f.site.administratorDeletionDueAt).toBeNull();
  f.site.administratorDeletionDueAt = new Date(0);
  expect(
    await applyAdminAction(f.manager, f.actor, {
      ...command,
      action: "cancel",
    }),
  ).toBe("conflict");
  expect(f.owner.deletionDueAt).toBeNull();
});

it("saves audited defaults in the native owners, permits override clearing and reads the effective session cap", async () => {
  const f = fixture();
  const reason = "Verify fixture limits";
  const edit = (
    command: Omit<Parameters<typeof changeAdminLimit>[2], "reason">,
  ) => changeAdminLimit(f.database, f.actor, { ...command, reason });
  stubs.actor.mockResolvedValueOnce(undefined);
  expect(
    await edit({ resource: "site-slots", accountId: null, value: 4 }),
  ).toBe("unauthorized");
  expect(
    await edit({
      resource: "site-slots",
      accountId: crypto.randomUUID(),
      value: 4,
    }),
  ).toBe("not-found");
  expect(
    await edit({ resource: "site-slots", accountId: f.accountId, value: 4 }),
  ).toBe("changed");
  expect(
    await edit({ resource: "site-slots", accountId: null, value: null }),
  ).toBe("changed");
  expect(f.upsert).toHaveBeenCalledWith(
    { accountId: f.accountId, override: 4 },
    ["accountId"],
  );
  for (const resource of [
    "account-storage-bytes",
    "panel-sessions",
    "subdomain-changes",
    "mcp-tokens",
    "export-cooldown-hours",
    "upload-file-bytes",
    "upload-batch-bytes",
    "upload-files-per-batch",
    "upload-processing-seconds",
    "versions-per-site",
    "draft-lease-seconds",
    "redirects-per-site",
    "monthly-site-traffic-bytes",
    "mcp-account-requests",
    "mcp-token-requests",
    "mcp-site-creations",
    "mcp-active-operations",
  ] as const) {
    expect(await edit({ resource, accountId: null, value: 10 })).toBe(
      "changed",
    );
    expect(await edit({ resource, accountId: f.accountId, value: null })).toBe(
      "changed",
    );
  }
  expect(await readPanelSessionLimit(f.manager, f.accountId, 5)).toBe(2);
  expect(await readPanelSessionLimit(f.manager, crypto.randomUUID(), 5)).toBe(
    4,
  );
  expect(await readUploadPolicy(f.manager, f.accountId)).toMatchObject({
    fileBytes: 50_000,
    processingSeconds: 10,
  });
  expect(await readUploadPolicy(f.manager, crypto.randomUUID())).toMatchObject({
    fileBytes: 100_000,
  });
  expect(await readVersionLimit(f.manager, f.accountId)).toBe(12);
  expect(await readVersionLimit(f.manager, crypto.randomUUID())).toBe(30);
});
