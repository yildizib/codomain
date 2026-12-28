import { beforeEach, expect, it, vi } from "vitest";
import {
  readAdminRestoreStatus,
  requestAdminRestore,
} from "../apps/api/src/admin-restore-apply";
import { createApiApplication } from "../apps/api/src/api.module";
import { createAccountRuntime } from "../apps/api/src/account-runtime";
import { serializeScopedRestoreAction } from "../contracts/src/admin";

const stubs = vi.hoisted(() => ({
  readScopedRestorePreview: vi.fn(),
  submitScopedRestoreRequest: vi.fn(),
  readScopedRestoreRun: vi.fn(),
  hasScopedRestoreAuthorization: vi.fn(),
  findAdminAudit: vi.fn(),
  lockActiveAdmin: vi.fn(),
}));
vi.mock("../modules/operations/dist/composition.js", async (original) => ({
  ...(await original<object>()),
  ...stubs,
}));
vi.mock("../modules/identity/dist/composition.js", async (original) => ({
  ...(await original<object>()),
  lockActiveAdmin: stubs.lockActiveAdmin,
}));
vi.mock("../apps/api/src/account-runtime", () => ({
  createAccountRuntime: vi.fn(),
}));

const id = "89caf3f3-64bc-439d-a0e2-4605254ac062";
const requestId = "8c6bd28c-dff6-44d4-975e-5d3ec143a577";
const backupId = "7b5781ed-d27c-42a4-b178-24b685bd3575";
const previewSha256 = "b".repeat(64);
const target = { scope: "account" as const, accountId: id };
const command = {
  kind: "scoped-restore" as const,
  target,
  backupManifestSha256: "a".repeat(64),
  previewSha256,
  reason: "Restore the reviewed account",
};
const input = { command, authorizationId: id, requestId };
const token = "s".repeat(43);
const actor = { adminId: id, version: 3, token };
const redis = {} as Parameters<typeof requestAdminRestore>[1];
const database = {
  manager: "manager",
  transaction: async (run: (manager: unknown) => unknown) => run("manager"),
} as unknown as Parameters<typeof requestAdminRestore>[0];

beforeEach(() => {
  vi.resetAllMocks();
  stubs.readScopedRestorePreview.mockResolvedValue(
    JSON.stringify({
      target,
      point: id,
      backupManifestSha256: command.backupManifestSha256,
      previewSha256,
      currentAccountPresent: true,
      sites: [],
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }),
  );
  stubs.lockActiveAdmin.mockResolvedValue({ id });
  stubs.hasScopedRestoreAuthorization.mockResolvedValue(true);
  stubs.findAdminAudit.mockResolvedValue(null);
  stubs.submitScopedRestoreRequest.mockResolvedValue(true);
});

it("queues the exact authorized command without the session token", async () => {
  expect(await requestAdminRestore(database, redis, actor, input)).toBe(
    "queued",
  );
  expect(stubs.hasScopedRestoreAuthorization).toHaveBeenCalledWith(
    "manager",
    {
      adminId: id,
      version: 3,
      sessionDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
    },
    id,
    serializeScopedRestoreAction(command),
    expect.any(Date),
  );
  const [, preview, run, serialized] =
    stubs.submitScopedRestoreRequest.mock.calls[0]!;
  expect([preview, run]).toEqual([previewSha256, { requestId, adminId: id }]);
  expect(serialized).not.toContain(token);
  expect(JSON.parse(serialized)).toEqual({
    ...input,
    adminId: id,
    version: 3,
    sessionDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
});

it.each([
  [
    "the preview expired",
    () => stubs.readScopedRestorePreview.mockResolvedValue(null),
  ],
  [
    "the grant does not match",
    () => stubs.hasScopedRestoreAuthorization.mockResolvedValue(false),
  ],
  [
    "the request ID was already recorded",
    () => stubs.findAdminAudit.mockResolvedValue({ outcome: "failed" }),
  ],
])("never reaches the Worker when %s", async (_reason, change) => {
  change();
  expect(await requestAdminRestore(database, redis, actor, input)).toBe(
    "unavailable",
  );
  expect(stubs.submitScopedRestoreRequest).not.toHaveBeenCalled();
});

it("rejects a disabled administrator and reports a missing Worker", async () => {
  stubs.submitScopedRestoreRequest.mockResolvedValue(false);
  expect(await requestAdminRestore(database, redis, actor, input)).toBe(
    "unavailable",
  );
  stubs.submitScopedRestoreRequest.mockClear();
  stubs.lockActiveAdmin.mockResolvedValue(null);
  expect(await requestAdminRestore(database, redis, actor, input)).toBe(
    "unauthorized",
  );
  expect(stubs.submitScopedRestoreRequest).not.toHaveBeenCalled();
});

it("prefers the durable outcome and never guesses a missing one", async () => {
  const status = () => readAdminRestoreStatus(database, redis, id, requestId);
  expect(await status()).toEqual({ status: "unknown" });
  stubs.readScopedRestoreRun.mockResolvedValue("running");
  expect(await status()).toEqual({ status: "running" });
  stubs.findAdminAudit.mockResolvedValue({ outcome: "failed" });
  expect(await status()).toEqual({ status: "failed" });
  stubs.findAdminAudit.mockResolvedValue({
    outcome: "succeeded",
    details: { preRestoreBackupId: backupId },
  });
  expect(await status()).toEqual({ status: "succeeded", backupId });
  expect(stubs.findAdminAudit).toHaveBeenLastCalledWith(
    "manager",
    requestId,
    id,
  );
  // An unrelated audit record under a chosen ID is not a restore outcome.
  stubs.readScopedRestoreRun.mockResolvedValue(undefined);
  stubs.findAdminAudit.mockResolvedValue({ outcome: "succeeded" });
  expect(await status()).toEqual({ status: "unknown" });
});

it("exposes apply and status only to a signed-in administrator from the panel", async () => {
  const origin = "https://panel.example.test";
  const applyRestore = vi.fn();
  const restoreStatus = vi.fn();
  vi.mocked(createAccountRuntime).mockResolvedValueOnce({
    panelOrigin: origin,
    customerAccessOpen: async () => false,
    adminAccess: {
      authenticatedSession: async (candidate: string) =>
        candidate === token ? { adminId: id, version: 3 } : undefined,
    },
    requestAdminRestore: applyRestore,
    readAdminRestoreStatus: restoreStatus,
  } as unknown as Awaited<ReturnType<typeof createAccountRuntime>>);
  const app = await createApiApplication();
  try {
    await app.listen(0, "127.0.0.1");
    const url = `${await app.getUrl()}/api/v1/admin/recovery`;
    const call = (
      path: string,
      body: object,
      session = token,
      source = origin,
    ) =>
      fetch(`${url}/${path}`, {
        method: "POST",
        headers: {
          Origin: source,
          Cookie: `__Host-codomain-admin-session=${session}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    expect((await call("apply", input, "x".repeat(43))).status).toBe(401);
    expect(
      (await call("apply", input, token, "https://other.example.test")).status,
    ).toBe(403);
    expect((await call("apply", { ...input, extra: true })).status).toBe(400);
    expect(applyRestore).not.toHaveBeenCalled();
    applyRestore
      .mockResolvedValueOnce("unauthorized")
      .mockResolvedValueOnce("unavailable")
      .mockResolvedValueOnce("queued");
    expect((await call("apply", input)).status).toBe(401);
    expect((await call("apply", input)).status).toBe(409);
    const queued = await call("apply", input);
    expect(queued.status).toBe(200);
    expect(await queued.json()).toEqual({ status: "queued" });
    expect(applyRestore).toHaveBeenLastCalledWith(actor, input);

    expect((await call("status", { requestId }, "x".repeat(43))).status).toBe(
      401,
    );
    expect((await call("status", { requestId: "invalid" })).status).toBe(400);
    restoreStatus.mockResolvedValue({ status: "succeeded", backupId });
    const status = await call("status", { requestId });
    expect(status.headers.get("Cache-Control")).toBe("no-store");
    expect(await status.json()).toEqual({ status: "succeeded", backupId });
    expect(restoreStatus).toHaveBeenCalledExactlyOnceWith(id, requestId);
  } finally {
    await app.close();
  }
});
