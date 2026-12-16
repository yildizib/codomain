import { randomUUID } from "node:crypto";
import { Not, type EntityManager } from "typeorm";
import {
  authorizesDraftWrite,
  isDraftLeaseHeld,
  isDraftLeaseProcessing,
  matchesDraftLease,
  type DraftLeaseGuard,
} from "../domain/draft-lease.js";
import { draftLeases, type DraftLeaseRow } from "./draft-lease-schema.js";
import { siteDraft, type SiteDraftRow } from "./site-draft.js";
import { uploadSessions } from "./upload-schema.js";

type AuthorizeSite = (
  manager: EntityManager,
  siteId: string,
) => Promise<boolean>;

async function discardLeaseUploads(
  manager: EntityManager,
  leaseId: string,
  finishingId: string | null,
) {
  await manager
    .getRepository(uploadSessions)
    .delete(finishingId ? { leaseId, id: Not(finishingId) } : { leaseId });
}

export async function invalidateTokenDraftLeases(
  manager: EntityManager,
  tokenId: string,
): Promise<void> {
  await manager.getRepository(draftLeases).update(
    { tokenId },
    {
      released: true,
      processingOperationId: null,
      processingExpiresAt: null,
    },
  );
  await manager.getRepository(uploadSessions).delete({ tokenId });
}

export async function discardSiteDraftLease(
  manager: EntityManager,
  siteId: string,
): Promise<void> {
  const draft = await manager.getRepository(siteDraft).findOne({
    where: { siteId },
    lock: { mode: "pessimistic_write" },
  });
  if (draft) {
    await manager.getRepository(draftLeases).delete({ draftId: draft.id });
    await manager.getRepository(uploadSessions).delete({ draftId: draft.id });
  }
}

interface DraftProcessing {
  siteId: string;
  tokenId: string;
  guard: DraftLeaseGuard;
  operationId: string;
}

function draftLeaseView(
  draft: SiteDraftRow,
  lease: DraftLeaseRow | null,
  now: Date,
) {
  const active =
    lease &&
    (isDraftLeaseHeld(lease, now) || isDraftLeaseProcessing(lease, now))
      ? {
          id: lease.id,
          expiresAt: lease.activityExpiresAt.toISOString(),
          processingUntil: isDraftLeaseProcessing(lease, now)
            ? lease.processingExpiresAt?.toISOString()
            : undefined,
          released: lease.released,
        }
      : null;
  return { draftId: draft.id, revision: draft.revision, lease: active };
}

export class PostgresDraftLeases {
  constructor(
    private readonly database: EntityManager,
    private readonly inactivitySeconds: number,
    private readonly clock = () => new Date(),
  ) {}

  read(siteId: string, authorize: AuthorizeSite) {
    return this.withDraft(siteId, authorize, async (_, draft, lease, now) => ({
      status: "read" as const,
      ...draftLeaseView(draft, lease, now),
    }));
  }

  acquire(
    siteId: string,
    tokenId: string,
    expected: Pick<DraftLeaseGuard, "draftId" | "revision">,
    authorize: AuthorizeSite,
  ) {
    return this.withDraft(
      siteId,
      authorize,
      async (manager, draft, lease, now) => {
        if (
          draft.id !== expected.draftId ||
          draft.revision !== expected.revision
        )
          return { status: "stale" } as const;
        if (
          lease &&
          (isDraftLeaseHeld(lease, now) || isDraftLeaseProcessing(lease, now))
        )
          return { status: "busy" } as const;

        const next = {
          draftId: draft.id,
          id: randomUUID(),
          workSessionId: randomUUID(),
          tokenId,
          inactivitySeconds: this.inactivitySeconds,
          activityExpiresAt: this.inactivityDeadline(now),
          released: false,
          processingOperationId: null,
          processingExpiresAt: null,
        };
        const repository = manager.getRepository(draftLeases);
        if (lease) await repository.update({ draftId: draft.id }, next);
        else await repository.insert(next);
        return {
          status: "acquired",
          draftId: draft.id,
          revision: draft.revision,
          leaseId: next.id,
          workSessionId: next.workSessionId,
          expiresAt: next.activityExpiresAt.toISOString(),
        } as const;
      },
    );
  }

  touch(
    siteId: string,
    tokenId: string,
    guard: DraftLeaseGuard,
    action: "heartbeat" | "read" | "release",
    authorize: AuthorizeSite,
  ) {
    return this.withDraft(
      siteId,
      authorize,
      async (manager, draft, lease, now) => {
        if (
          !lease ||
          lease.tokenId !== tokenId ||
          lease.workSessionId !== guard.workSessionId
        )
          return { status: "not-found" } as const;
        if (
          !matchesDraftLease(draft, lease, guard, tokenId) ||
          !isDraftLeaseHeld(lease, now)
        )
          return { status: "stale" } as const;

        const repository = manager.getRepository(draftLeases);
        if (action === "release") {
          await repository.update({ draftId: draft.id }, { released: true });
          const finishingId = isDraftLeaseProcessing(lease, now)
            ? lease.processingOperationId
            : null;
          await discardLeaseUploads(manager, lease.id, finishingId);
          return {
            status: finishingId ? "finishing" : "released",
          } as const;
        }
        const activityExpiresAt = this.inactivityDeadline(
          now,
          lease.inactivitySeconds,
        );
        await repository.update({ draftId: draft.id }, { activityExpiresAt });
        return {
          status: action === "read" ? "read" : "renewed",
          ...draftLeaseView(draft, { ...lease, activityExpiresAt }, now),
        } as const;
      },
    );
  }

  forceRelease(
    siteId: string,
    leaseId: string,
    processing: "cancel" | "finish",
    authorize: AuthorizeSite,
    record: (manager: EntityManager, now: Date) => Promise<void>,
  ) {
    return this.withDraft(
      siteId,
      authorize,
      async (manager, draft, lease, now) => {
        if (!lease || lease.id !== leaseId) return { status: "stale" } as const;
        const isProcessing = isDraftLeaseProcessing(lease, now);
        if (!isDraftLeaseHeld(lease, now) && !isProcessing)
          return { status: "released" } as const;
        if (lease.released && processing === "finish")
          return { status: "finishing" } as const;

        const allowCompletion = isProcessing && processing === "finish";
        await manager.getRepository(draftLeases).update(
          { draftId: draft.id },
          allowCompletion
            ? { released: true }
            : {
                released: true,
                processingOperationId: null,
                processingExpiresAt: null,
              },
        );
        await discardLeaseUploads(
          manager,
          lease.id,
          allowCompletion ? lease.processingOperationId : null,
        );
        await record(manager, now);
        return { status: allowCompletion ? "finishing" : "released" } as const;
      },
    );
  }

  startProcessing(
    processing: DraftProcessing,
    prepare:
      Date | ((manager: EntityManager, now: Date) => Promise<Date | null>),
    authorize: AuthorizeSite,
  ) {
    const { siteId, tokenId, guard, operationId } = processing;
    return this.withDraft(
      siteId,
      authorize,
      async (manager, draft, lease, now) => {
        if (!lease) return { status: "stale" } as const;
        if (
          authorizesDraftWrite(draft, lease, guard, tokenId, now, operationId)
        )
          return {
            status: "processing",
            deadline: lease.processingExpiresAt,
          } as const;
        if (
          lease.processingOperationId === operationId ||
          !authorizesDraftWrite(draft, lease, guard, tokenId, now)
        )
          return { status: "stale" } as const;
        const deadline =
          prepare instanceof Date ? prepare : await prepare(manager, now);
        if (!deadline || !(deadline > now)) return { status: "stale" } as const;
        await manager.getRepository(draftLeases).update(
          { draftId: draft.id },
          {
            processingOperationId: operationId,
            processingExpiresAt: deadline,
          },
        );
        return { status: "processing", deadline } as const;
      },
    );
  }

  finishProcessing(
    processing: DraftProcessing,
    authorize: AuthorizeSite,
    commit?: (manager: EntityManager) => Promise<void>,
  ) {
    const { siteId, tokenId, guard, operationId } = processing;
    return this.withDraft(
      siteId,
      authorize,
      async (manager, draft, lease, now) => {
        if (
          !lease ||
          !authorizesDraftWrite(draft, lease, guard, tokenId, now, operationId)
        )
          return { status: "stale" } as const;

        if (commit) {
          const result = await manager
            .getRepository(siteDraft)
            .increment(
              { id: draft.id, revision: guard.revision },
              "revision",
              1,
            );
          if (result.affected !== 1)
            throw new Error("Draft revision changed while locked.");
          await commit(manager);
        }
        const active = isDraftLeaseHeld(lease, now);
        await manager.getRepository(draftLeases).update(
          { draftId: draft.id },
          {
            released: !active,
            activityExpiresAt:
              active && commit
                ? this.inactivityDeadline(now, lease.inactivitySeconds)
                : lease.activityExpiresAt,
            processingOperationId: null,
            processingExpiresAt: null,
          },
        );
        return { status: commit ? "committed" : "settled" } as const;
      },
    );
  }

  withDraftWrite<Result>(
    siteId: string,
    tokenId: string,
    guard: DraftLeaseGuard,
    authorize: AuthorizeSite,
    action: (
      manager: EntityManager,
      now: Date,
      renew: () => Promise<unknown>,
    ) => Promise<Result>,
    operationId?: string,
  ) {
    return this.withDraft(
      siteId,
      authorize,
      async (manager, draft, lease, now) => {
        if (
          !lease ||
          !authorizesDraftWrite(draft, lease, guard, tokenId, now, operationId)
        )
          return { status: "stale" } as const;
        return action(manager, now, () =>
          manager.getRepository(draftLeases).update(
            { draftId: draft.id },
            {
              activityExpiresAt: this.inactivityDeadline(
                now,
                lease.inactivitySeconds,
              ),
            },
          ),
        );
      },
    );
  }

  private inactivityDeadline(now: Date, recorded?: number | null) {
    return new Date(
      now.getTime() + (recorded ?? this.inactivitySeconds) * 1000,
    );
  }

  private withDraft<Result>(
    siteId: string,
    authorize: AuthorizeSite,
    action: (
      manager: EntityManager,
      draft: SiteDraftRow,
      lease: DraftLeaseRow | null,
      now: Date,
    ) => Promise<Result>,
  ) {
    return this.database.transaction(async (manager) => {
      if (!(await authorize(manager, siteId)))
        return { status: "not-found" } as const;
      const draft = await manager.getRepository(siteDraft).findOne({
        where: { siteId },
        lock: { mode: "pessimistic_write" },
      });
      if (!draft) return { status: "not-found" } as const;
      const lease = await manager.getRepository(draftLeases).findOne({
        where: { draftId: draft.id },
        lock: { mode: "pessimistic_write" },
      });
      return action(manager, draft, lease, this.clock());
    });
  }
}
