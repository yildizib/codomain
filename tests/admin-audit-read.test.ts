import { beforeEach, expect, it, vi } from "vitest";
import { decodeAdminCursor } from "../apps/api/src/admin-cursor";
import { readAdminAuditPage } from "../apps/api/src/admin-audit-read";
import { adminAuditSchema } from "../contracts/src/admin";

const mocks = vi.hoisted(() => ({
  lockActiveAdmin: vi.fn(),
  readAdminEmails: vi.fn(),
  listAdminAudit: vi.fn(),
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  lockActiveAdmin: mocks.lockActiveAdmin,
  readAdminEmails: mocks.readAdminEmails,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  listAdminAudit: mocks.listAdminAudit,
}));

const manager = {};
const database = {
  transaction: (work: (value: unknown) => unknown) => work(manager),
} as unknown as Parameters<typeof readAdminAuditPage>[0];
const actor = { adminId: "a", version: 0 } as Parameters<
  typeof readAdminAuditPage
>[1];
const adminId = "33333333-3333-4333-8333-333333333333";
const accountId = "11111111-1111-4111-8111-111111111111";
const at = new Date("2026-12-28T10:00:00.000Z");
const entry = (id: string, action: string, details: object | null) => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  occurredAt: at,
  actor: adminId,
  action,
  outcome: "succeeded",
  details,
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.lockActiveAdmin.mockResolvedValue({ id: adminId });
  mocks.readAdminEmails.mockResolvedValue(
    new Map([[adminId, "ops@example.test"]]),
  );
});

it("refuses callers without an active administrator and rejects a bad cursor", async () => {
  mocks.lockActiveAdmin.mockResolvedValue(undefined);
  expect(await readAdminAuditPage(database, actor, {})).toBe("unauthorized");
  mocks.lockActiveAdmin.mockResolvedValue({ id: adminId });
  expect(await readAdminAuditPage(database, actor, { cursor: "zz" })).toBe(
    "invalid",
  );
  expect(mocks.listAdminAudit).not.toHaveBeenCalled();
});

it("exposes an allowlist only and never a secret-bearing detail", async () => {
  mocks.listAdminAudit.mockResolvedValue({
    entries: [
      entry("1", "limit.site-slots", {
        accountId,
        scope: "account",
        reason: "Support case 42",
        previous: "5",
        next: "9",
        authorizationId: "secret-authorization",
        previewSha256: "f".repeat(64),
      }),
      entry("2", "mail.delivery-policy", {
        reason: "policy",
        next: '{"smtpPassword":"hunter2","token":"abc"}',
        mailId: "mail-1",
      }),
      entry("3", "smtp.replace", { reason: "rotate", next: "smtp://u:p@h" }),
      entry("4", "restore.apply", { next: "backup-secret", previous: "x" }),
      entry("5", "traffic.top-up.site:abc:2026-12:5", {
        siteId: accountId,
        accountId,
        scope: "site",
        reason: "r",
        next: "15",
      }),
    ],
    next: null,
  });
  const page = await readAdminAuditPage(database, actor, {});
  const parsed = adminAuditSchema.parse(page);
  const text = JSON.stringify(parsed);
  for (const secret of [
    "hunter2",
    'abc"',
    "smtp://",
    "backup-secret",
    "secret-authorization",
    "ffff",
    "mail-1",
    "sha256",
  ])
    expect(text).not.toContain(secret);
  expect(parsed.entries[0]).toEqual({
    id: "00000000-0000-4000-8000-000000000001",
    occurredAt: "2026-12-28T10:00:00.000Z",
    actor: "ops@example.test",
    action: "limit.site-slots",
    target: { scope: "account", accountId, siteId: null },
    outcome: "succeeded",
    reason: "Support case 42",
    previous: "5",
    next: "9",
  });
  expect(parsed.entries[1]).toMatchObject({
    reason: "policy",
    previous: null,
    next: null,
    target: null,
  });
  expect(parsed.entries[3]).toMatchObject({
    reason: null,
    previous: null,
    next: null,
  });
  expect(parsed.entries[4]).toMatchObject({
    next: "15",
    target: { scope: "site", siteId: accountId },
  });
});

it("keeps system actors as written, drops malformed identifiers and passes the filter and cursor on", async () => {
  mocks.listAdminAudit.mockResolvedValue({
    entries: [
      {
        ...entry("1", "recovery.run", {
          accountId: "not-a-uuid",
          scope: "platform",
        }),
        actor: "recovery-cli",
      },
    ],
    next: { occurredAt: at, id: accountId },
  });
  const page = await readAdminAuditPage(database, actor, {
    action: "recovery",
    limit: 3,
  });
  expect(page).not.toBe("unauthorized");
  const parsed = adminAuditSchema.parse(page);
  expect(parsed.entries[0]).toMatchObject({
    actor: "recovery-cli",
    target: { scope: "platform", accountId: null },
  });
  expect(decodeAdminCursor(parsed.nextCursor ?? undefined)).toEqual({
    at,
    id: accountId,
  });
  expect(mocks.listAdminAudit).toHaveBeenCalledWith(manager, {
    action: "recovery",
    limit: 3,
  });
  expect(mocks.readAdminEmails).toHaveBeenCalledWith(manager, ["recovery-cli"]);
});
