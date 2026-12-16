import { In, IsNull, type EntityManager } from "typeorm";
import {
  announcementRecipient,
  announcementRelease,
} from "./announcement-schedule.js";
import { mailSubmission } from "./mail-submission.js";
import { quotaNotificationMail } from "./quota-notification-mail.js";

export async function holdRestoredMail(manager: EntityManager, now: Date) {
  await manager
    .getRepository(mailSubmission)
    .update(
      { status: "processing" },
      { status: "failed", error: "smtp-unknown", finishedAt: now },
    );
  await manager
    .getRepository(quotaNotificationMail)
    .update(
      { state: In(["pending", "queued"]) },
      { state: "skipped", updatedAt: now },
    );
  await manager
    .getRepository(announcementRecipient)
    .update({ emailStatus: "queued" }, { emailStatus: "skipped" });
  const releases = manager.getRepository(announcementRelease);
  for (const { id, settings } of await releases.findBy({
    preparedAt: IsNull(),
  })) {
    if (!settings.channels.includes("email")) continue;
    await releases.update(
      id,
      settings.channels.includes("dashboard")
        ? { settings: { ...settings, channels: ["dashboard"] } }
        : { preparedAt: now },
    );
  }
}
