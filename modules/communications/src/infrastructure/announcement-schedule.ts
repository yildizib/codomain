import {
  announcementScheduleSchema,
  type AnnouncementSchedule,
  type AnnouncementPlacement,
} from "@codomain/contracts/announcements";
import {
  EntitySchema,
  IsNull,
  LessThanOrEqual,
  MoreThan,
  type EntityManager,
} from "typeorm";
import {
  announcementCandidates,
  type AnnouncementAudienceReaders,
} from "./announcement-audience.js";
import { announcementDraft } from "./announcement-drafts.js";

export interface AnnouncementReleaseRow {
  id: string;
  version: number;
  dashboardVersion: number;
  startsAt: Date;
  endsAt: Date;
  settings: AnnouncementSchedule;
  preparedAt: Date | null;
  frozenRecipients: number | null;
  resurfaced: number;
}

export interface AnnouncementEngagement {
  version: number;
  language: "en" | "tr";
  viewAt: string;
  readAt?: string;
  dismissedAt?: string;
}
export interface AnnouncementEmailResult {
  version: number;
  language: "en" | "tr";
  status: "queued" | "sent" | "failed" | "skipped";
}
export interface AnnouncementRecipientRow {
  announcementId: string;
  accountId: string;
  dashboardAt: Date | null;
  viewAt: Date | null;
  readAt: Date | null;
  dismissedAt: Date | null;
  dismissedPlacements: AnnouncementPlacement[];
  language: "en" | "tr" | null;
  emailOperationId: string | null;
  emailStatus: "queued" | "sent" | "failed" | "skipped" | null;
  emailVersion: number | null;
  emailLanguage: "en" | "tr" | null;
  emailHistory: AnnouncementEmailResult[];
  engagementHistory: AnnouncementEngagement[];
}

export const announcementRelease = new EntitySchema<AnnouncementReleaseRow>({
  name: "AnnouncementRelease",
  tableName: "communications_announcement_release",
  columns: {
    id: { name: "announcement_id", type: "uuid", primary: true },
    version: { type: "integer" },
    dashboardVersion: { name: "dashboard_version", type: "integer" },
    startsAt: { name: "starts_at", type: "timestamptz" },
    endsAt: { name: "ends_at", type: "timestamptz" },
    settings: { type: "jsonb" },
    preparedAt: { name: "prepared_at", type: "timestamptz", nullable: true },
    frozenRecipients: {
      name: "frozen_recipients",
      type: "integer",
      nullable: true,
    },
    resurfaced: { type: "integer", default: 0 },
  },
});

export const announcementRecipient = new EntitySchema<AnnouncementRecipientRow>(
  {
    name: "AnnouncementRecipient",
    tableName: "communications_announcement_recipient",
    columns: {
      announcementId: { name: "announcement_id", type: "uuid", primary: true },
      accountId: { name: "account_id", type: "uuid", primary: true },
      dashboardAt: {
        name: "dashboard_at",
        type: "timestamptz",
        nullable: true,
      },
      viewAt: { name: "view_at", type: "timestamptz", nullable: true },
      readAt: { name: "read_at", type: "timestamptz", nullable: true },
      dismissedAt: {
        name: "dismissed_at",
        type: "timestamptz",
        nullable: true,
      },
      dismissedPlacements: {
        name: "dismissed_placements",
        type: "jsonb",
        default: [],
      },
      language: { type: "varchar", length: 2, nullable: true },
      emailOperationId: {
        name: "email_operation_id",
        type: "uuid",
        nullable: true,
        unique: true,
      },
      emailStatus: { name: "email_status", type: "varchar", nullable: true },
      emailVersion: { name: "email_version", type: "integer", nullable: true },
      emailLanguage: {
        name: "email_language",
        type: "varchar",
        length: 2,
        nullable: true,
      },
      emailHistory: { name: "email_history", type: "jsonb", default: [] },
      engagementHistory: {
        name: "engagement_history",
        type: "jsonb",
        default: [],
      },
    },
    indices: [
      {
        name: "ix_announcement_recipient_owner",
        columns: ["accountId", "dashboardAt"],
      },
    ],
  },
);

export async function scheduleAnnouncement(
  manager: EntityManager,
  readers: AnnouncementAudienceReaders,
  input: AnnouncementSchedule,
  now: Date,
) {
  const draft = await manager.getRepository(announcementDraft).findOne({
    where: { id: input.id },
    lock: { mode: "pessimistic_write" },
  });
  if (!draft) return { status: "missing" } as const;
  const releases = manager.getRepository(announcementRelease);
  if (
    draft.version !== input.version ||
    (await releases.existsBy({ id: draft.id }))
  ) {
    return { status: "conflict" } as const;
  }
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (endsAt <= now) return { status: "expired" } as const;
  await releases.insert({
    id: draft.id,
    version: draft.version,
    dashboardVersion: draft.version,
    startsAt,
    endsAt,
    settings: input,
    preparedAt: null,
    frozenRecipients: null,
  });
  let frozenRecipients: number | null = null;
  if (input.targeting === "static") {
    frozenRecipients = 0;
    const recipients = manager.getRepository(announcementRecipient);
    let batch: Pick<
      AnnouncementRecipientRow,
      "announcementId" | "accountId"
    >[] = [];
    for await (const candidate of announcementCandidates(
      manager,
      readers,
      input.audience,
      now,
    )) {
      batch.push({ announcementId: draft.id, accountId: candidate.accountId });
      frozenRecipients++;
      if (batch.length === 100) {
        await recipients.insert(batch);
        batch = [];
      }
    }
    if (batch.length) await recipients.insert(batch);
    await releases.update(draft.id, { frozenRecipients });
  }
  return {
    status: "scheduled",
    schedule: {
      id: draft.id,
      version: draft.version,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      frozenRecipients,
    },
  } as const;
}

export async function lockDueAnnouncement(manager: EntityManager, now: Date) {
  const row = await manager.getRepository(announcementRelease).findOne({
    where: {
      preparedAt: IsNull(),
      startsAt: LessThanOrEqual(now),
      endsAt: MoreThan(now),
    },
    order: { startsAt: "ASC", id: "ASC" },
    lock: { mode: "pessimistic_write", onLocked: "skip_locked" },
  });
  return row
    ? { ...row, settings: announcementScheduleSchema.parse(row.settings) }
    : undefined;
}
