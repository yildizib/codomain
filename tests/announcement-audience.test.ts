import { expect, it, vi } from "vitest";
import {
  announcementAudienceSchema,
  type AnnouncementAudience,
} from "../contracts/src/announcements";
import { previewAnnouncementAudience } from "../modules/communications/src/infrastructure/announcement-audience";
import { announcementReaders } from "./fixtures/announcement-audience-readers";

const now = new Date("2026-12-16T12:00:00Z");
const accountId = "ad17f943-25d6-4a45-80f8-5ad47bdc61fc";
const email = "owner@example.test";

function fixture() {
  const findAccounts = vi.fn().mockResolvedValue([
    { id: accountId, email, language: "tr" },
    {
      id: "another",
      email: "other@example.test",
      language: "en",
      suspendedAt: now,
    },
  ]);
  const findSignIn = vi.fn().mockResolvedValue({ recordedAt: now });
  const findMcp = vi.fn().mockResolvedValue(true);
  const repositories = {
    PasswordAccount: { find: findAccounts },
    SignInActivity: { findOne: findSignIn },
    SiteActivity: { existsBy: findMcp },
    Site: {
      find: vi.fn().mockResolvedValue([{ id: "site", state: "online" }]),
    },
    FileReference: {
      findBy: vi.fn().mockResolvedValue([
        { blobId: "blob", siteId: "site" },
        { blobId: "blob", siteId: "site" },
      ]),
    },
    VerifiedBlob: {
      findBy: vi
        .fn()
        .mockResolvedValue([{ id: "blob", size: 80, sha256: "hash" }]),
    },
    StorageLimit: { findOneBy: vi.fn().mockResolvedValue({ bytes: 100 }) },
    TrafficPolicy: {
      findOne: vi.fn().mockResolvedValue({ model: "pool", poolLimit: "100" }),
    },
    TrafficMonth: {
      findOneBy: vi
        .fn()
        .mockResolvedValue({ confirmedBytes: "100", topUpBytes: "20" }),
    },
    CustomerNotificationPreference: {
      findOneBy: vi.fn(({ channel }: { channel: string }) => ({
        enabled: channel === "email",
      })),
    },
  };
  const manager = {
    getRepository: ({
      options,
    }: {
      options: { name: keyof typeof repositories };
    }) => repositories[options.name],
  } as unknown as Parameters<typeof previewAnnouncementAudience>[0];
  return { manager, findAccounts, findSignIn, findMcp };
}

it("combines account, usage and activity filters while keeping opt-in channels separate", async () => {
  const { manager, findAccounts, findSignIn, findMcp } = fixture();
  const date = now.toISOString();
  const filter: AnnouncementAudience = {
    accounts: [accountId],
    emails: [email.toUpperCase()],
    languages: ["tr"],
    statuses: ["active"],
    registered: { from: date, through: date },
    lastSignIn: { from: date, through: date },
    usedMcpSince: date,
    sites: { min: 1, max: 2 },
    activeSites: { min: 1, max: 1 },
    minimumStoragePercent: 80,
    minimumTrafficPercent: 83,
  };
  const preview = await previewAnnouncementAudience(
    manager,
    announcementReaders,
    filter,
    now,
  );
  expect(preview).toEqual({
    matched: 1,
    dashboard: 0,
    email: 1,
    sample: [
      {
        accountId,
        email,
        language: "tr",
        status: "active",
        dashboardEnabled: false,
        emailEnabled: true,
      },
    ],
  });
  expect(findAccounts.mock.calls[0]?.[0].where[0].email.value).toEqual([email]);
  expect(findSignIn).toHaveBeenCalledWith(
    expect.objectContaining({ where: { accountId, outcome: "success" } }),
  );
  expect(findMcp).toHaveBeenCalledWith(
    expect.objectContaining({ accountId, channel: "mcp" }),
  );
  for (const mismatch of [
    { minimumTrafficPercent: 84 },
    { minimumStoragePercent: 81 },
    { activeSites: { min: 0, max: 0 } },
    {
      lastSignIn: {
        from: "2026-12-16T12:00:01Z",
        through: "2026-12-16T12:00:01Z",
      },
    },
  ]) {
    expect(
      await previewAnnouncementAudience(
        manager,
        announcementReaders,
        { ...filter, ...mismatch },
        now,
      ),
    ).toEqual({
      matched: 0,
      dashboard: 0,
      email: 0,
      sample: [],
    });
  }
  findMcp.mockResolvedValueOnce(false);
  expect(
    (
      await previewAnnouncementAudience(
        manager,
        announcementReaders,
        filter,
        now,
      )
    ).matched,
  ).toBe(0);
});

it("counts beyond the result sample and walks recipient batches without inflating channel counts", async () => {
  const { manager, findAccounts } = fixture();
  findAccounts
    .mockResolvedValueOnce(
      Array.from({ length: 100 }, (_, n) => ({
        id: `${n}`,
        email,
        language: "tr",
      })),
    )
    .mockResolvedValueOnce([
      { id: "next", email, language: "tr", deletionDueAt: now },
    ]);
  const {
    matched,
    dashboard,
    email: enabled,
    sample,
  } = await previewAnnouncementAudience(manager, announcementReaders, {}, now);
  expect({ matched, dashboard, enabled }).toEqual({
    matched: 101,
    dashboard: 0,
    enabled: 101,
  });
  expect(sample).toHaveLength(50);
  expect(findAccounts).toHaveBeenCalledTimes(2);
});

it("rejects inverted ranges and accepts an empty filter for all verified recipients", () => {
  expect(announcementAudienceSchema.safeParse({}).success).toBe(true);
  expect(
    announcementAudienceSchema.safeParse({ sites: { min: 2, max: 1 } }).success,
  ).toBe(false);
  expect(
    announcementAudienceSchema.safeParse({
      lastSignIn: {
        from: "2026-12-16T12:00:00Z",
        through: "2026-12-16T11:00:00Z",
      },
    }).success,
  ).toBe(false);
});
