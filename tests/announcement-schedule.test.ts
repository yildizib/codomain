import { expect, it, vi } from "vitest";
import { announcementScheduleSchema } from "../contracts/src/announcements";
import {
  finishAnnouncementEmail,
  prepareDueAnnouncement,
  renderQueuedAnnouncementEmail,
} from "../modules/communications/src/infrastructure/announcement-delivery";
import { scheduleAnnouncement } from "../modules/communications/src/infrastructure/announcement-schedule";
import {
  listCustomerAnnouncements,
  updateCustomerAnnouncement,
} from "../modules/communications/src/infrastructure/customer-announcements";
import { recordCriticalIntent } from "../modules/operations/src/infrastructure/critical-jobs";
import { announcementReaders } from "./fixtures/announcement-audience-readers";
import { manageAnnouncement } from "../modules/communications/src/infrastructure/announcement-management";
import {
  openAnnouncementCsv,
  readAnnouncementReport,
} from "../modules/communications/src/infrastructure/announcement-report";

const id = "a0098b40-760d-446d-9391-f065476867d8";
const accountId = "47cbc72a-b97a-48a4-84ae-0edb0722e31d";
const operationId = "bf017af6-eb75-4fe8-8d2d-5ab6b0f001a2";
const now = new Date("2026-12-16T15:00:00Z");
const startsAt = new Date("2026-12-16T14:55:00Z");
const endsAt = new Date("2026-12-16T15:10:00Z");
const settings = announcementScheduleSchema.parse({
  id,
  version: 2,
  startsAt: startsAt.toISOString(),
  endsAt: endsAt.toISOString(),
  targeting: "static",
  audience: { languages: ["en"] },
  channels: ["dashboard", "email"],
  placements: ["notification", "banner", "modal"],
  dismissible: { banner: true, modal: false },
});
const release = {
  resurfaced: 0,
  id,
  version: 2,
  dashboardVersion: 2,
  settings,
  startsAt,
  endsAt,
  preparedAt: now,
};
const draft = {
  id,
  version: 2,
  content: {
    severity: "warning",
    translations: {
      en: { title: "Maintenance", body: "<strong>Unavailable</strong>" },
      tr: null,
    },
  },
};
const target = {
  accountId,
  announcementId: id,
  readAt: null,
  viewAt: null,
  dismissedAt: null,
  dismissedPlacements: [],
  engagementHistory: [],
  emailHistory: [],
  emailOperationId: operationId,
  emailStatus: "queued",
};

function fixture() {
  const repos = {
    AnnouncementDraft: {
      existsBy: vi.fn().mockResolvedValue(true),
      findOne: vi.fn().mockResolvedValue(draft),
      findOneBy: vi.fn().mockResolvedValue(draft),
    },
    AnnouncementVersion: {
      findOneBy: vi.fn().mockResolvedValue(draft),
      existsBy: vi.fn().mockResolvedValue(true),
    },
    AnnouncementRelease: {
      existsBy: vi.fn().mockResolvedValue(false),
      insert: vi.fn(),
      update: vi.fn(),
      findOne: vi.fn().mockResolvedValue(release),
      find: vi.fn().mockResolvedValue([release]),
      findOneByOrFail: vi.fn().mockResolvedValue(release),
      findOneBy: vi.fn().mockResolvedValue(release),
      increment: vi.fn(),
    },
    PasswordAccount: {
      find: vi
        .fn()
        .mockResolvedValue([
          { id: accountId, email: "owner@example.test", language: "tr" },
        ]),
    },
    AnnouncementRecipient: {
      insert: vi.fn(),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
      find: vi.fn().mockResolvedValue([target]),
      findOne: vi.fn().mockResolvedValue(target),
      findOneBy: vi.fn().mockResolvedValue(target),
    },
    CustomerNotificationPreference: {
      findOneBy: vi.fn().mockResolvedValue({ enabled: true }),
    },
    CriticalOperation: { insert: vi.fn() },
    CriticalDispatch: { insert: vi.fn() },
  };
  type Manager = Parameters<typeof scheduleAnnouncement>[0];
  const manager = {
    getRepository: (entity: { options: { name: keyof typeof repos } }) =>
      repos[entity.options.name],
    queryRunner: { isTransactionActive: true },
    transaction: (execute: (transaction: Manager) => unknown): unknown =>
      execute(manager),
  } as unknown as Manager;
  return { manager, ...repos };
}

it("freezes matched accounts for static delivery and refuses expired, stale, or repeated schedules", async () => {
  const {
    manager,
    AnnouncementDraft,
    AnnouncementRelease,
    AnnouncementRecipient,
  } = fixture();
  AnnouncementDraft.findOne.mockResolvedValueOnce(null);
  expect(
    await scheduleAnnouncement(manager, announcementReaders, settings, now),
  ).toEqual({
    status: "missing",
  });
  expect(
    await scheduleAnnouncement(
      manager,
      announcementReaders,
      { ...settings, version: 1 },
      now,
    ),
  ).toEqual({ status: "conflict" });
  AnnouncementRelease.existsBy.mockResolvedValueOnce(true);
  expect(
    await scheduleAnnouncement(manager, announcementReaders, settings, now),
  ).toEqual({
    status: "conflict",
  });
  expect(
    await scheduleAnnouncement(manager, announcementReaders, settings, endsAt),
  ).toEqual({
    status: "expired",
  });
  expect(
    await scheduleAnnouncement(manager, announcementReaders, settings, now),
  ).toMatchObject({
    status: "scheduled",
    schedule: { frozenRecipients: 1, version: 2 },
  });
  expect(AnnouncementRecipient.insert).toHaveBeenCalledExactlyOnceWith([
    { announcementId: id, accountId },
  ]);
  expect(AnnouncementRelease.update).toHaveBeenCalledExactlyOnceWith(id, {
    frozenRecipients: 1,
  });
  expect(
    await scheduleAnnouncement(
      manager,
      announcementReaders,
      { ...settings, targeting: "dynamic" },
      now,
    ),
  ).toMatchObject({
    status: "scheduled",
    schedule: { frozenRecipients: null },
  });
  expect(AnnouncementRecipient.insert).toHaveBeenCalledOnce();
  expect(
    announcementScheduleSchema.safeParse({
      ...settings,
      startsAt: settings.endsAt,
    }).success,
  ).toBe(false);
  expect(
    announcementScheduleSchema.safeParse({
      ...settings,
      channels: ["email", "email"],
    }).success,
  ).toBe(false);
});

it("rechecks static members and current preferences, records durable jobs, and renders an inert HTML fallback", async () => {
  const {
    manager,
    AnnouncementRelease,
    AnnouncementRecipient,
    AnnouncementDraft,
    CriticalDispatch,
    CustomerNotificationPreference,
  } = fixture();
  AnnouncementRelease.findOne.mockResolvedValueOnce(null);
  expect(
    await prepareDueAnnouncement(
      manager,
      announcementReaders,
      now,
      recordCriticalIntent,
    ),
  ).toBeUndefined();
  expect(
    await prepareDueAnnouncement(
      manager,
      announcementReaders,
      now,
      recordCriticalIntent,
    ),
  ).toEqual([accountId]);
  const state = AnnouncementRecipient.update.mock.calls[0]?.[1];
  expect(state).toMatchObject({
    language: "tr",
    emailStatus: "queued",
    dashboardAt: now,
  });
  expect(CriticalDispatch.insert).toHaveBeenCalledExactlyOnceWith({
    operationId: state.emailOperationId,
    createdAt: now,
    dispatchedAt: null,
  });
  AnnouncementRelease.findOne.mockResolvedValueOnce({
    ...release,
    settings: { ...settings, targeting: "dynamic", audience: {} },
  });
  CustomerNotificationPreference.findOneBy
    .mockResolvedValueOnce({ enabled: false })
    .mockResolvedValueOnce({ enabled: false });
  expect(
    await prepareDueAnnouncement(
      manager,
      announcementReaders,
      now,
      recordCriticalIntent,
    ),
  ).toEqual([]);
  expect(AnnouncementRecipient.insert).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      emailOperationId: null,
      dashboardAt: null,
    }),
  );
  expect(
    await renderQueuedAnnouncementEmail(
      manager,
      announcementReaders,
      operationId,
      endsAt,
    ),
  ).toBeUndefined();
  CustomerNotificationPreference.findOneBy.mockResolvedValueOnce({
    enabled: false,
  });
  expect(
    await renderQueuedAnnouncementEmail(
      manager,
      announcementReaders,
      operationId,
      now,
    ),
  ).toBeUndefined();
  AnnouncementDraft.findOneBy.mockResolvedValueOnce(null);
  expect(
    await renderQueuedAnnouncementEmail(
      manager,
      announcementReaders,
      operationId,
      now,
    ),
  ).toMatchObject({
    language: "en",
    mail: {
      subject: "Maintenance",
      text: expect.stringContaining("<strong>Unavailable</strong>"),
      html: expect.stringContaining("&lt;strong&gt;Unavailable&lt;/strong&gt;"),
    },
  });
  await finishAnnouncementEmail(manager, operationId, "sent");
  expect(AnnouncementRecipient.update).toHaveBeenLastCalledWith(
    { emailOperationId: operationId, emailStatus: "queued" },
    { emailStatus: "sent" },
  );
});

it("loads the active localized Dashboard and keeps customer read and dismissal state separate", async () => {
  const {
    manager,
    AnnouncementRecipient,
    AnnouncementRelease,
    CustomerNotificationPreference,
  } = fixture();
  expect(
    await listCustomerAnnouncements(manager, accountId, "tr", now),
  ).toEqual([
    {
      id,
      version: 2,
      title: "Maintenance",
      body: "<strong>Unavailable</strong>",
      severity: "warning",
      placements: ["notification", "banner", "modal"],
      dismissible: { banner: true, modal: false },
      readAt: null,
      dismissedPlacements: [],
      resurfaced: 0,
      endsAt: settings.endsAt,
    },
  ]);
  const pick = { id, version: 2 };
  const update = (action: "view" | "read") =>
    updateCustomerAnnouncement(
      manager,
      accountId,
      { ...pick, action },
      now,
      "tr",
    );
  const dismiss = (placement: "modal" | "toast" | "banner") =>
    updateCustomerAnnouncement(
      manager,
      accountId,
      { ...pick, action: "dismiss", placement },
      now,
      "tr",
    );
  expect(await update("view")).toBe(true);
  expect(await update("read")).toBe(true);
  expect(await dismiss("modal")).toBe(false);
  expect(await dismiss("toast")).toBe(false);
  expect(await dismiss("banner")).toBe(true);
  expect(
    AnnouncementRecipient.update.mock.calls.map((call) => call[1]),
  ).toMatchObject([
    {
      viewAt: now,
      engagementHistory: [
        { version: 2, language: "tr", viewAt: now.toISOString() },
      ],
    },
    {
      viewAt: now,
      readAt: now,
      engagementHistory: [{ readAt: now.toISOString() }],
    },
    {
      viewAt: now,
      dismissedAt: now,
      dismissedPlacements: ["banner"],
      engagementHistory: [{ dismissedAt: now.toISOString() }],
    },
  ]);
  AnnouncementRecipient.findOne.mockResolvedValueOnce(null);
  expect(await update("view")).toBe(false);
  AnnouncementRelease.findOne.mockResolvedValueOnce(null);
  expect(await update("view")).toBe(false);
  CustomerNotificationPreference.findOneBy
    .mockResolvedValueOnce({ enabled: false })
    .mockResolvedValueOnce({ enabled: false });
  expect(await update("view")).toBe(false);
  expect(
    await listCustomerAnnouncements(manager, accountId, "tr", now),
  ).toEqual([]);
});

it("updates Dashboard revisions without queueing email and resends only after an explicit request", async () => {
  const {
    manager,
    AnnouncementRelease,
    AnnouncementRecipient,
    CriticalDispatch,
  } = fixture();
  const apply = (
    action: "apply-version" | "resurface" | "mark-unread" | "resend-email",
    at = now,
  ) =>
    manageAnnouncement(
      manager,
      announcementReaders,
      recordCriticalIntent,
      { id, version: 2, action },
      at,
    );
  AnnouncementRelease.findOne.mockResolvedValueOnce(null);
  expect(await apply("apply-version")).toEqual({ status: "missing" });
  expect(await apply("apply-version", endsAt)).toEqual({ status: "conflict" });
  expect(await apply("apply-version")).toEqual({
    status: "changed",
    affected: 1,
  });
  expect(AnnouncementRelease.update).toHaveBeenLastCalledWith(id, {
    dashboardVersion: 2,
  });
  expect(await apply("resurface")).toEqual({ status: "changed", affected: 1 });
  expect(await apply("mark-unread")).toEqual({
    status: "changed",
    affected: 1,
  });
  expect(CriticalDispatch.insert).not.toHaveBeenCalled();
  expect(
    AnnouncementRecipient.update.mock.calls.map((call) => call[1]),
  ).toEqual([{ dismissedAt: null, dismissedPlacements: [] }, { readAt: null }]);
  expect(await apply("resend-email")).toEqual({
    status: "changed",
    affected: 0,
  });
  AnnouncementRecipient.find.mockResolvedValueOnce([
    {
      ...target,
      language: "en",
      emailLanguage: "en",
      emailVersion: 1,
      emailStatus: "sent",
    },
  ]);
  expect(await apply("resend-email")).toEqual({
    status: "changed",
    affected: 1,
  });
  expect(AnnouncementRecipient.update.mock.lastCall?.[1]).toMatchObject({
    emailVersion: 2,
    emailStatus: "queued",
    emailHistory: [{ version: 1, language: "en", status: "sent" }],
  });
  expect(CriticalDispatch.insert).toHaveBeenCalledOnce();
});

it("reports aggregate and per-version history after current read and dismissal state has been reset", async () => {
  const { manager, AnnouncementRecipient, AnnouncementRelease } = fixture();
  AnnouncementRecipient.find.mockResolvedValue([
    {
      ...target,
      dashboardAt: now,
      language: "tr",
      emailLanguage: "tr",
      emailStatus: "sent",
      emailVersion: 2,
      emailHistory: [{ version: 1, language: "en", status: "sent" }],
      engagementHistory: [
        {
          version: 1,
          language: "en",
          viewAt: now.toISOString(),
          readAt: now.toISOString(),
          dismissedAt: now.toISOString(),
        },
        { version: 2, language: "tr", viewAt: now.toISOString() },
      ],
    },
  ]);
  expect(await readAnnouncementReport(manager, id)).toMatchObject({
    targets: 1,
    views: 1,
    reads: 1,
    dismissals: 1,
    readRate: 1,
    emailSent: 2,
    emailPending: 0,
    breakdown: [
      { version: 1, language: "en", views: 1, reads: 1, emailSent: 1 },
      { version: 2, language: "tr", views: 1, reads: 0, emailSent: 1 },
    ],
  });
  const csv = await openAnnouncementCsv(manager, id);
  expect(csv).toBeDefined();
  let exported = "";
  for await (const line of csv!) exported += line;
  expect(exported).toContain(
    `${accountId},dashboard,1,en,available,${now.toISOString()}`,
  );
  expect(exported).toContain(`${accountId},email,2,tr,sent,,,`);
  expect(exported).not.toContain("Unavailable");
  AnnouncementRelease.findOneBy
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(null);
  expect(await readAnnouncementReport(manager, id)).toBeUndefined();
  expect(await openAnnouncementCsv(manager, id)).toBeUndefined();
});
