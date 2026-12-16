import { randomUUID } from "node:crypto";
import {
  In,
  LessThan,
  MoreThanOrEqual,
  type DataSource,
  type EntityManager,
} from "typeorm";
import type { LoginDetails } from "../application/login-challenges.js";
import {
  passwordAccount,
  signInActivity,
  signInAlert,
  type SecurityAlertKind,
  type SignInActivityRow,
} from "./account-schema.js";

const retentionMs = 90 * 86_400_000;
const failureAlertWindowMs = 60 * 60_000;

type Entry = Pick<
  LoginDetails,
  "method" | "ip" | "device" | "browser" | "deviceKey"
> & {
  accountId: string | null;
  outcome: SignInActivityRow["outcome"];
  accountFailures?: number;
};

export class PostgresSignInActivity {
  constructor(
    private readonly database: DataSource,
    private readonly recordIntent: (
      manager: EntityManager,
      id: string,
      now: Date,
    ) => Promise<void>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async record(entry: Entry): Promise<boolean> {
    return this.database.transaction(async (manager) => {
      const activity = manager.getRepository(signInActivity);
      const alerts = manager.getRepository(signInAlert);
      const { accountFailures, ...details } = entry;
      const owner = entry.accountId
        ? await manager.getRepository(passwordAccount).findOne({
            where: { id: entry.accountId },
            lock: { mode: "pessimistic_write" },
          })
        : null;
      const id = randomUUID();
      const recordedAt = this.now();
      let kind: SecurityAlertKind | undefined;
      if (
        owner?.verifiedAt &&
        details.outcome === "success" &&
        !(await activity.existsBy({
          accountId: owner.id,
          deviceKey: details.deviceKey,
          outcome: "success",
          recordedAt: MoreThanOrEqual(
            new Date(recordedAt.getTime() - retentionMs),
          ),
        }))
      ) {
        kind = "new-device";
      }
      if (
        owner?.verifiedAt &&
        details.outcome === "incorrect-password" &&
        accountFailures === 5 &&
        !(await alerts.existsBy({
          accountId: owner.id,
          kind: "password-failures",
          recordedAt: MoreThanOrEqual(
            new Date(recordedAt.getTime() - failureAlertWindowMs),
          ),
        }))
      ) {
        kind = "password-failures";
      }
      await activity.insert({
        id,
        accountId: owner?.id ?? null,
        recordedAt,
        method: details.method,
        outcome: details.outcome,
        ip: details.ip,
        device: details.device,
        browser: details.browser,
        deviceKey: details.deviceKey,
      });
      if (!owner || !kind) return false;
      const alertId = randomUUID();
      await alerts.insert({
        id: alertId,
        accountId: owner.id,
        activityId: id,
        kind,
        recordedAt,
      });
      await this.recordIntent(manager, alertId, recordedAt);
      return true;
    });
  }

  async list(accountId: string) {
    const recordedAt = MoreThanOrEqual(
      new Date(this.now().getTime() - retentionMs),
    );
    const [activity, alerts] = await Promise.all([
      this.database.getRepository(signInActivity).find({
        where: { accountId, recordedAt },
        order: { recordedAt: "DESC", id: "DESC" },
        take: 50,
      }),
      this.database.getRepository(signInAlert).find({
        where: { accountId, recordedAt },
        order: { recordedAt: "DESC", id: "DESC" },
        take: 50,
      }),
    ]);
    const alertSubjects = alerts.length
      ? await this.database.getRepository(signInActivity).findBy({
          accountId,
          id: In(alerts.map(({ activityId }) => activityId)),
        })
      : [];
    const byId = new Map(alertSubjects.map((entry) => [entry.id, entry]));
    return {
      activity: activity.map(
        ({ id, recordedAt, ip, device, browser, method, outcome }) => ({
          id,
          recordedAt: recordedAt.toISOString(),
          ip,
          device,
          browser,
          method,
          outcome,
        }),
      ),
      alerts: alerts.flatMap(({ id, activityId, kind, recordedAt }) => {
        const subject = byId.get(activityId);
        if (!subject) return [];
        return [
          {
            id,
            activityId,
            kind,
            recordedAt: recordedAt.toISOString(),
            ip: subject.ip,
            device: subject.device,
            browser: subject.browser,
          },
        ];
      }),
    };
  }

  async pendingAlert(id: string) {
    const alert = await this.database
      .getRepository(signInAlert)
      .findOneBy({ id });
    if (!alert) return undefined;
    const activity = await this.database
      .getRepository(signInActivity)
      .findOneBy({
        id: alert.activityId,
        accountId: alert.accountId,
      });
    const owner = await this.database
      .getRepository(passwordAccount)
      .findOneBy({ id: alert.accountId });
    if (!owner || !activity) return undefined;
    return {
      accountId: owner.id,
      email: owner.email,
      language: owner.language,
      kind: alert.kind,
      activity,
    };
  }

  async owns(id: string) {
    return this.database.getRepository(signInAlert).existsBy({ id });
  }

  async prune(now: Date) {
    await this.database
      .getRepository(signInActivity)
      .delete({ recordedAt: LessThan(new Date(now.getTime() - retentionMs)) });
  }
}
