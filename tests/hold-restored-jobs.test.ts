import { expect, it, vi } from "vitest";
import { holdRestoredMail } from "../modules/communications/src/infrastructure/restore-delivery";
import { holdRestoredOperations } from "../modules/operations/src/infrastructure/restore-jobs";
import { rescheduleRestoredSeoReports } from "../modules/publishing/src/infrastructure/seo-report";

const now = new Date("2026-07-01T10:00:00.000Z");
const inStates = (states: string[]) =>
  expect.objectContaining({ type: "in", value: states });

function fixture() {
  const repositories = {
    CriticalOperation: { update: vi.fn() },
    CriticalDispatch: { delete: vi.fn() },
    McpOperation: { update: vi.fn() },
    OwnerExport: { update: vi.fn() },
    MailSubmission: { update: vi.fn() },
    QuotaNotificationMail: { update: vi.fn() },
    AnnouncementRecipient: { update: vi.fn() },
    AnnouncementRelease: {
      update: vi.fn(),
      findBy: vi.fn().mockResolvedValue([
        { id: "mixed", settings: { channels: ["dashboard", "email"] } },
        { id: "email", settings: { channels: ["email"] } },
        { id: "dashboard", settings: { channels: ["dashboard"] } },
      ]),
    },
    SeoReport: { update: vi.fn() },
  };
  const getRepository = ({
    options,
  }: {
    options: { name: keyof typeof repositories };
  }) => repositories[options.name];
  return {
    repositories,
    manager: { getRepository } as unknown as Parameters<
      typeof holdRestoredOperations
    >[0],
  };
}

it("holds ambiguous dispatches, expires old export artifacts, and only reschedules local analysis", async () => {
  const { manager, repositories } = fixture();
  await holdRestoredOperations(manager, now);
  await rescheduleRestoredSeoReports(manager, now);
  expect(repositories.CriticalOperation.update).toHaveBeenCalledExactlyOnceWith(
    { status: inStates(["pending", "running"]) },
    { status: "uncertain" },
  );
  expect(repositories.CriticalDispatch.delete).toHaveBeenCalledExactlyOnceWith({
    dispatchedAt: expect.objectContaining({ type: "isNull" }),
  });
  expect(repositories.McpOperation.update).toHaveBeenCalledWith(
    { status: inStates(["pending", "running"]) },
    expect.objectContaining({
      status: "failed",
      cancellable: false,
      result: '{"status":"stale"}',
    }),
  );
  expect(repositories.OwnerExport.update).toHaveBeenCalledWith(
    { status: inStates(["queued", "ready"]) },
    { status: "expired", archiveId: null, readyMailId: null },
  );
  expect(repositories.SeoReport.update).toHaveBeenCalledWith(
    { status: inStates(["pending", "running"]) },
    { status: "pending", claimId: null, attempts: 0, nextAt: now },
  );
});

it("does not replay restored mail; dashboard announcements retain their schedule", async () => {
  const { manager, repositories } = fixture();
  await holdRestoredMail(manager, now);
  expect(repositories.MailSubmission.update).toHaveBeenCalledExactlyOnceWith(
    { status: "processing" },
    { status: "failed", error: "smtp-unknown", finishedAt: now },
  );
  expect(repositories.QuotaNotificationMail.update).toHaveBeenCalledWith(
    { state: inStates(["pending", "queued"]) },
    { state: "skipped", updatedAt: now },
  );
  expect(repositories.AnnouncementRecipient.update).toHaveBeenCalledWith(
    { emailStatus: "queued" },
    { emailStatus: "skipped" },
  );
  expect(repositories.AnnouncementRelease.update.mock.calls).toEqual([
    ["mixed", { settings: { channels: ["dashboard"] } }],
    ["email", { preparedAt: now }],
  ]);
});
