import { BullModule, Processor, WorkerHost } from "@nestjs/bullmq";
import {
  Inject,
  Injectable,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Queue, type Job } from "bullmq";
import { Redis } from "ioredis";
import nodemailer from "nodemailer";
import {
  AccountLinkDeliveries,
  createAccountLinkCipher,
  createLoginOtpCipher,
  PostgresLoginChallenges,
  PostgresAdminAccess,
  PostgresAdminSupport,
  PostgresSignInActivity,
  readIdentityRuntime,
  readCustomerAlertRecipient,
  panelRevocationsChannel,
} from "@codomain/identity/composition";
import {
  createAdminSmtpSettingsCipher,
  completeQuotaMail,
  notificationUpdatesChannel,
  readSupportStartedRecipient,
  readSuspensionRecipient,
  readAdministrativeRecipient,
  PostgresSmtpSettings,
  pruneNotifications,
  pruneQuotaMail,
  queueDueQuotaMail,
  readQuotaMail,
  quotaMailExpired,
  submitConfiguredMailWithReceipt,
  startQuotaMailAttempt,
  trackMailSubmission,
  pruneMailSubmissions,
  prepareDueAnnouncement,
  readQueuedAnnouncementEmail,
  renderQueuedAnnouncementEmail,
  finishAnnouncementEmail,
  type MailSubmissionContext,
} from "@codomain/communications/composition";
import { dispatchPending, executeClaimed } from "@codomain/operations";
import {
  pruneIdleTrafficTransfers,
  pruneMcpTrafficNotices,
  pruneStorageNotices,
  refreshCustomerUsage,
} from "@codomain/usage/composition";
import {
  BullMqCriticalQueue,
  criticalQueueName,
  expireOwnerExports,
  failOwnerExport,
  listQueuedOwnerExports,
  PostgresCriticalJobs,
  recordCriticalIntent,
  recordAdminAudit,
  pruneAdminAudit,
  pruneSiteMutationReceipts,
  pruneMcpOperations,
  pruneSiteActivity,
  PrivateExportFiles,
  readUploadAlert,
  readOwnerExportMail,
  workerDispatchHeartbeat,
  type CriticalJobPayload,
} from "@codomain/operations/composition";
import { deliverAccountLink } from "./account-link-mail.js";
import { createWorkerDatabase } from "./database.js";
import { deliverLoginCode } from "./login-code-mail.js";
import { deliverSignInAlert } from "./sign-in-alert-mail.js";
import { sweepRecoveryRecords } from "./site-deletion.js";
import {
  discardOwnerExportOrphans,
  prepareOwnerArchive,
} from "./owner-export.js";
import { createUploadWorker } from "./upload-worker.js";
import { createSeoWorker } from "./seo-worker.js";
import { UsageReportSweep } from "./usage-report-sweep.js";
import { deliverNextDashboardTrafficNotice } from "./traffic-notification-delivery.js";
import { submitTrafficQuotaMail } from "./traffic-quota-mail.js";
import { deliverOperatorAlerts } from "./operator-alerts.js";
import {
  PrivateUploadFiles,
  readRetainedStorageUsage,
} from "@codomain/content/composition";
import {
  readPlatformAddresses,
  readAnnouncementSiteCounts,
} from "@codomain/sites/composition";
import {
  lastAnnouncementSignIn,
  listAnnouncementCandidates,
} from "@codomain/identity/composition";
import { hasMcpSiteActivity } from "@codomain/operations/composition";
import {
  currentTrafficQuota,
  readStorageLimits,
} from "@codomain/usage/composition";

const workerContext = Symbol("Identity worker context");
const ownerExportsQueueName = "owner-exports";
type OwnerExportJob = { exportId: string };

async function createWorkerContext(
  runtime: NonNullable<ReturnType<typeof readIdentityRuntime>>,
  env: NodeJS.ProcessEnv,
) {
  const host = env.CODOMAIN_SMTP_HOST;
  const sender = env.CODOMAIN_MAIL_FROM;
  if (!host || !sender)
    throw new Error("Identity Worker requires SMTP host and sender.");
  const port = Number(env.CODOMAIN_SMTP_PORT ?? 25);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid SMTP port.");
  const mail = nodemailer.createTransport({
    host,
    port,
    disableFileAccess: true,
    disableUrlAccess: true,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  const cipher = createAccountLinkCipher(runtime.key);
  const database = createWorkerDatabase(env);
  await database.initialize();
  const adminAccess = new PostgresAdminAccess(database, recordAdminAudit);
  const smtpSettings = new PostgresSmtpSettings(database);
  const smtpCipher = createAdminSmtpSettingsCipher(runtime.key);
  const queue = new BullMqCriticalQueue({ host: runtime.redisHost });
  const notificationPublisher = new Redis({
    host: runtime.redisHost,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  const uploadFiles = new PrivateUploadFiles(
    env.CODOMAIN_UPLOAD_DIRECTORY ?? "/var/lib/codomain/uploads",
  );
  const exportFiles = new PrivateExportFiles(env.CODOMAIN_EXPORT_DIRECTORY);
  const exportsQueue = new Queue<OwnerExportJob>(ownerExportsQueueName, {
    connection: { host: runtime.redisHost },
  });
  const suffix = readPlatformAddresses(env, runtime.panelOrigin).suffix;
  return {
    database,
    recoveryLedgerDirectory: env.CODOMAIN_RECOVERY_LEDGER_DIRECTORY,
    recoveryWitnessDirectory: env.CODOMAIN_RECOVERY_WITNESS_DIRECTORY,
    adminAccess,
    smtpSettings,
    smtpCipher,
    queue,
    notificationPublisher,
    uploadFiles,
    exportFiles,
    exportsQueue,
    suffix,
    uploads: createUploadWorker(database, env, runtime.redisHost),
    seo: createSeoWorker(database, uploadFiles, suffix),
    mail,
    sender,
    panelOrigin: runtime.panelOrigin,
    operations: new PostgresCriticalJobs(database),
    deliveries: new AccountLinkDeliveries(database, cipher.open),
    loginCodes: new PostgresLoginChallenges(
      database,
      createLoginOtpCipher(runtime.key),
      recordCriticalIntent,
    ),
    activity: new PostgresSignInActivity(database, recordCriticalIntent),
  };
}

type WorkerContext = Awaited<ReturnType<typeof createWorkerContext>>;
const announcementReaders = {
  listAnnouncementCandidates,
  lastAnnouncementSignIn,
  hasMcpSiteActivity,
  readAnnouncementSiteCounts,
  readRetainedStorageUsage,
  readStorageLimits,
  currentTrafficQuota,
};

@Processor(ownerExportsQueueName)
class OwnerExportProcessor
  extends WorkerHost
  implements OnModuleInit, OnModuleDestroy
{
  private timer: NodeJS.Timeout | undefined;
  private pending: Promise<void> | undefined;
  private stopped = false;
  private nextOrphanSweepAt = 0;

  constructor(@Inject(workerContext) private readonly context: WorkerContext) {
    super();
  }

  onModuleInit() {
    this.schedule();
  }

  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.pending = this.reconcile()
        .catch(() => {
          console.error("Owner export reconciliation failed.");
        })
        .finally(() => this.schedule());
    }, 2_000);
  }

  private async reconcile() {
    const { database, exportsQueue, exportFiles } = this.context;
    for (const { id } of await listQueuedOwnerExports(database.manager)) {
      await exportsQueue.add(
        "prepare",
        { exportId: id },
        {
          jobId: id,
          attempts: 3,
          backoff: { type: "exponential", delay: 1_000 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    }
    const now = new Date();
    await expireOwnerExports(
      database.manager,
      now,
      ({ accountId, archiveId }) => exportFiles.discard(accountId, archiveId),
    );
    if (now.getTime() >= this.nextOrphanSweepAt) {
      this.nextOrphanSweepAt = now.getTime() + 600_000;
      await discardOwnerExportOrphans(database.manager, exportFiles, now);
    }
  }

  async process(job: Job<OwnerExportJob>) {
    const {
      database,
      exportFiles,
      uploadFiles,
      suffix,
      notificationPublisher,
    } = this.context;
    try {
      await prepareOwnerArchive(
        database.manager,
        job.data.exportId,
        exportFiles,
        uploadFiles,
        suffix,
        (accountId) =>
          notificationPublisher
            .publish(notificationUpdatesChannel, accountId)
            .catch(() => {
              console.error("Unable to signal a prepared owner export.");
            }),
      );
    } catch {
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        await failOwnerExport(database.manager, job.data.exportId);
      }
      throw new Error("Owner export preparation failed.");
    }
  }

  async onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.pending;
  }
}

@Processor(criticalQueueName)
class IdentityDeliveryProcessor extends WorkerHost {
  constructor(@Inject(workerContext) private readonly context: WorkerContext) {
    super();
  }

  async process(job: Job<CriticalJobPayload>) {
    const {
      operations,
      deliveries,
      loginCodes,
      activity,
      mail,
      sender,
      smtpSettings,
      smtpCipher,
      panelOrigin,
    } = this.context;
    try {
      const id = job.data.operationId;
      const manager = this.context.database.manager;
      async function send(
        message: {
          to: string;
          subject: string;
          text: string;
          html?: string;
        },
        context: MailSubmissionContext,
      ) {
        const active = await smtpSettings.active();
        const receipt = await trackMailSubmission(
          manager,
          message.to,
          context,
          async (messageId) => {
            const outgoing = { ...message, messageId };
            if (active)
              return submitConfiguredMailWithReceipt(
                smtpCipher.open(active),
                outgoing,
              );
            const result = await mail.sendMail({ from: sender, ...outgoing });
            return {
              outcome: result.accepted.length === 1 ? "sent" : "failed",
              responseCode:
                Number(/^[245]\d{2}\b/.exec(result.response)?.[0]) || null,
            };
          },
        );
        if (receipt.outcome !== "sent")
          throw new Error("Identity mail was not accepted.");
      }
      const administrativeNotice = await readAdministrativeRecipient(
        manager,
        id,
      );
      const suspensionNotice = await readSuspensionRecipient(manager, id);
      const ownerNotice =
        administrativeNotice ??
        suspensionNotice ??
        (await readSupportStartedRecipient(manager, id));
      if (ownerNotice) {
        return await executeClaimed(
          operations,
          id,
          async () => {
            const { accountId } = ownerNotice;
            const recipient = await readCustomerAlertRecipient(
              manager,
              accountId,
            );
            if (!recipient) return;
            await this.context.notificationPublisher
              .publish(notificationUpdatesChannel, accountId)
              .catch(() => {
                console.error(
                  "Unable to signal an administrative notification.",
                );
              });
            const turkish = recipient.language === "tr";
            if (administrativeNotice?.administrativeKind) {
              const { administrativeKind } = administrativeNotice;
              if (
                administrativeKind === "sessions-ended" ||
                administrativeKind === "password-renewal-required"
              ) {
                await this.context.notificationPublisher.publish(
                  panelRevocationsChannel,
                  `account:${accountId}`,
                );
              }
              const bodies = {
                "account-deletion-scheduled": turkish
                  ? "Bir yönetici hesabınızın silinmesini planladı. Silme tarihini görmek ve verilerinizi dışa aktarmak için kontrol panelinize girin."
                  : "An administrator scheduled your account for deletion. Open your Dashboard to see the deadline and export your data.",
                "account-deletion-cancelled": turkish
                  ? "Bir yönetici hesabınızın silinmesini iptal etti."
                  : "An administrator cancelled your account deletion.",
                "site-deletion-scheduled": turkish
                  ? "Bir yönetici sitelerinizden birinin yedi gün içinde silinmesini planladı."
                  : "An administrator scheduled one of your sites for deletion in seven days.",
                "site-deletion-cancelled": turkish
                  ? "Bir yönetici sitelerinizden birinin silinmesini iptal etti."
                  : "An administrator cancelled the deletion of one of your sites.",
                "sessions-ended": turkish
                  ? "Bir yönetici Codomain oturumlarınızı sonlandırdı. Devam etmek için yeniden giriş yapın."
                  : "An administrator ended your Codomain sessions. Sign in again to continue.",
                "password-renewal-required": turkish
                  ? "Bir yönetici oturumlarınızı sonlandırdı. Yeniden giriş yapmadan önce Codomain parolanızı sıfırlayın."
                  : "An administrator ended your sessions. Reset your Codomain password before signing in again.",
                "mcp-tokens-revoked": turkish
                  ? "Bir yönetici MCP anahtarlarınızı kalıcı olarak iptal etti."
                  : "An administrator permanently revoked your MCP tokens.",
              };
              await send(
                {
                  to: recipient.email,
                  subject: turkish
                    ? "Codomain yönetici işlemi bildirimi"
                    : "Codomain administrative action notice",
                  text: bodies[administrativeKind],
                },
                {
                  accountId,
                  language: recipient.language,
                  template: "administrative-notice",
                },
              );
              return;
            }
            const scope = suspensionNotice?.suspensionScope;
            const suspensionText =
              scope === "site"
                ? turkish
                  ? "Sitelerinizden biri askıya alındı."
                  : "One of your sites was suspended."
                : turkish
                  ? "Hesabınız askıya alındı."
                  : "Your account was suspended.";
            await send(
              scope
                ? {
                    to: recipient.email,
                    subject: turkish
                      ? "Codomain askıya alma bildirimi"
                      : "Codomain suspension notice",
                    text: suspensionText,
                  }
                : {
                    to: recipient.email,
                    subject: turkish
                      ? "Codomain destek oturumu başladı"
                      : "Codomain support session started",
                    text: turkish
                      ? "Bir yönetici hesabınız için salt okunur destek oturumu başlattı."
                      : "An administrator started a read-only support session for your account.",
                  },
              {
                accountId,
                language: recipient.language,
                template:
                  scope === "site"
                    ? "site-suspension"
                    : scope === "account"
                      ? "account-suspension"
                      : "support-started",
              },
            );
          },
          new Date(),
        );
      }
      const exportMail = await readOwnerExportMail(manager, id, new Date());
      if (exportMail) {
        return await executeClaimed(
          operations,
          id,
          async () => {
            const recipient = await readCustomerAlertRecipient(
              manager,
              exportMail.accountId,
            );
            if (!recipient) return;
            await send(
              recipient.language === "tr"
                ? {
                    to: recipient.email,
                    subject: "Codomain veri arşiviniz hazır",
                    text: "Veri arşivinizi indirmek için Codomain kontrol panelindeki Veri dışa aktarma bölümüne gidin.",
                  }
                : {
                    to: recipient.email,
                    subject: "Your Codomain data export is ready",
                    text: "To download your data archive, open Data exports in your Codomain Dashboard.",
                  },
              {
                accountId: exportMail.accountId,
                language: recipient.language,
                template: "owner-export-ready",
              },
            );
          },
          new Date(),
        );
      }
      const quotaMail = await readQuotaMail(manager, id);
      if (quotaMail) {
        return await executeClaimed(
          operations,
          id,
          async () => {
            if (quotaMailExpired(quotaMail, new Date())) {
              await completeQuotaMail(
                manager,
                quotaMail,
                "skipped",
                new Date(),
              );
              return;
            }
            let responseCode: number | null = null;
            const outcome = await submitTrafficQuotaMail(
              manager,
              quotaMail,
              async (message, recipient) => {
                await startQuotaMailAttempt(
                  manager,
                  quotaMail,
                  recipient,
                  message.messageId,
                  new Date(),
                );
                const settings = await smtpSettings.active();
                if (!settings) return "transient";
                const receipt = await submitConfiguredMailWithReceipt(
                  smtpCipher.open(settings),
                  message,
                );
                responseCode = receipt.responseCode;
                return receipt.outcome;
              },
            );
            await completeQuotaMail(
              manager,
              quotaMail,
              outcome,
              new Date(),
              responseCode,
            );
          },
          new Date(),
        );
      }
      if (await readQueuedAnnouncementEmail(manager, id)) {
        return await executeClaimed(
          operations,
          id,
          async () => {
            const recipient = await renderQueuedAnnouncementEmail(
              manager,
              announcementReaders,
              id,
              new Date(),
            );
            if (!recipient) {
              await finishAnnouncementEmail(manager, id, "skipped");
              return;
            }
            const active = await smtpSettings.active();
            const receipt = active
              ? await trackMailSubmission(
                  manager,
                  recipient.email,
                  {
                    accountId: recipient.accountId,
                    template: "announcement",
                    language: recipient.language,
                  },
                  (messageId) =>
                    submitConfiguredMailWithReceipt(smtpCipher.open(active), {
                      ...recipient.mail,
                      messageId,
                    }),
                )
              : undefined;
            await finishAnnouncementEmail(
              manager,
              id,
              receipt?.outcome === "sent" ? "sent" : "failed",
              recipient.language,
            );
          },
          new Date(),
        );
      }
      const uploadAlert = await readUploadAlert(
        this.context.database.manager,
        id,
      );
      if (uploadAlert) {
        return await executeClaimed(
          operations,
          id,
          async () => {
            const recipient =
              uploadAlert.recipient === "admin"
                ? await this.context.adminAccess.alertRecipient()
                : await readCustomerAlertRecipient(
                    this.context.database.manager,
                    uploadAlert.accountId,
                  );
            if (!recipient) return;
            const turkish = recipient.language === "tr";
            await send(
              {
                to: recipient.email,
                subject: turkish
                  ? "Codomain yüklemeyi engelledi"
                  : "Codomain blocked an upload",
                text: turkish
                  ? "Güvenlik taraması bir dosyayı reddetti. Temiz taslak değiştirilmedi."
                  : "The security scan rejected a file. The last clean draft was preserved.",
              },
              {
                ...(uploadAlert.recipient !== "admin" && {
                  accountId: uploadAlert.accountId,
                }),
                language: recipient.language,
                template: "upload-blocked",
              },
            );
          },
          new Date(),
        );
      }
      if (await loginCodes.owns(id)) {
        return await deliverLoginCode(
          id,
          operations,
          loginCodes,
          send,
          () => new Date(),
        );
      }
      if (await activity.owns(id)) {
        return await deliverSignInAlert(
          id,
          operations,
          activity,
          send,
          panelOrigin,
        );
      }
      return await deliverAccountLink(
        id,
        operations,
        deliveries,
        send,
        panelOrigin,
        () => new Date(),
      );
    } catch {
      // BullMQ stores the failure message. SMTP responses can contain the destination address.
      throw new Error("Identity mail delivery failed.");
    }
  }
}

@Injectable()
class RecoveryProtectionSweep implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private pending: Promise<void> | undefined;
  private stopped = false;

  constructor(@Inject(workerContext) private readonly context: WorkerContext) {}

  onModuleInit() {
    this.schedule();
  }

  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      const {
        database,
        recoveryLedgerDirectory,
        recoveryWitnessDirectory,
        uploadFiles,
        exportFiles,
      } = this.context;
      this.pending = sweepRecoveryRecords(
        database,
        recoveryLedgerDirectory,
        async (id) => {
          await exportFiles.discardAccount(id);
          await uploadFiles.discardVerifiedAccount(id);
        },
        recoveryWitnessDirectory,
      )
        .catch(() =>
          console.error(
            "Recovery record protection failed. Pending records will be retried.",
          ),
        )
        .finally(() => this.schedule());
    }, 2_000);
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.pending;
  }
}

@Injectable()
class SeoSweep implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private pending: Promise<void> | undefined;
  private stopped = false;
  constructor(@Inject(workerContext) private readonly context: WorkerContext) {}
  onModuleInit() {
    this.schedule();
  }
  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.pending = this.context
        .seo()
        .catch(() => console.error("Static SEO analysis failed."))
        .finally(() => this.schedule());
    }, 2_000);
  }
  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.pending;
  }
}
@Injectable()
class UploadCommitSweep implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private pending: Promise<void> | undefined;
  private stopped = false;

  constructor(@Inject(workerContext) private readonly context: WorkerContext) {}

  onModuleInit() {
    this.schedule();
  }

  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.pending = this.context.uploads
        .sweep()
        .catch(() =>
          console.error(
            "Upload processing failed. Pending uploads will be retried.",
          ),
        )
        .finally(() => this.schedule());
    }, 2_000);
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.pending;
    this.context.uploads.close();
  }
}

@Injectable()
class IdentityDispatch implements OnModuleInit, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private dispatch: Promise<void> | undefined;
  private stopping = false;
  private nextPruneAt = 0;
  private nextActivityPruneAt = 0;
  private nextHeartbeatAt = 0;
  private nextAlertAt = 0;

  constructor(@Inject(workerContext) private readonly context: WorkerContext) {}

  onModuleInit(): void {
    this.scheduleDispatch();
  }

  private scheduleDispatch(): void {
    if (this.stopping) return;
    this.timer = setTimeout(() => {
      this.dispatch = this.runDispatch();
    }, 1000);
  }

  private async runDispatch(): Promise<void> {
    const {
      operations,
      queue,
      loginCodes,
      activity,
      adminAccess,
      database,
      notificationPublisher,
    } = this.context;
    try {
      await dispatchPending(operations, queue, 20);
      const now = new Date();
      if (now.getTime() >= this.nextHeartbeatAt) {
        await notificationPublisher.set(
          workerDispatchHeartbeat,
          "ready",
          "EX",
          30,
        );
        this.nextHeartbeatAt = now.getTime() + 5000;
      }
      if (now.getTime() >= this.nextAlertAt) {
        this.nextAlertAt = now.getTime() + 15_000;
        await deliverOperatorAlerts(
          database.manager,
          notificationPublisher,
          async () => {
            const envelope = await this.context.smtpSettings.active();
            return envelope
              ? this.context.smtpCipher.open(envelope)
              : undefined;
          },
          now,
          this.context.panelOrigin,
        ).catch(() => {
          console.error("Operator alert delivery failed.");
        });
      }
      for (let i = 0; i < 20; i++) {
        if (
          !(await deliverNextDashboardTrafficNotice(
            database.manager,
            now,
            (accountId) =>
              notificationPublisher
                .publish(notificationUpdatesChannel, accountId)
                .catch(() => {
                  console.error(
                    "Unable to signal a committed customer notification.",
                  );
                }),
          ))
        )
          break;
      }
      for (let i = 0; i < 20; i++) {
        if (
          !(await queueDueQuotaMail(
            database.manager,
            now,
            recordCriticalIntent,
          ))
        )
          break;
      }
      const dashboardUpdates = await prepareDueAnnouncement(
        database.manager,
        announcementReaders,
        now,
        recordCriticalIntent,
      );
      for (const accountId of dashboardUpdates ?? []) {
        await notificationPublisher
          .publish(notificationUpdatesChannel, accountId)
          .catch(() => {
            console.error("Unable to signal a committed announcement.");
          });
      }
      if (now.getTime() >= this.nextPruneAt) {
        await loginCodes.discardExpired(now);
        this.nextPruneAt = now.getTime() + 60_000;
      }
      if (now.getTime() >= this.nextActivityPruneAt) {
        await activity.prune(now);
        await adminAccess.pruneExpired(now);
        await pruneAdminAudit(database, now);
        await PostgresAdminSupport.pruneExpired(
          database,
          recordAdminAudit,
          now,
        );
        await pruneSiteMutationReceipts(database, now);
        await pruneMcpOperations(database.manager, now);
        await pruneSiteActivity(database.manager, now);
        await pruneNotifications(database.manager, now);
        await pruneQuotaMail(database.manager, now);
        await pruneMailSubmissions(database.manager, now);
        await pruneStorageNotices(database.manager, now);
        await pruneIdleTrafficTransfers(database.manager, now);
        await pruneMcpTrafficNotices(database.manager, now);
        this.nextActivityPruneAt = now.getTime() + 60 * 60_000;
      }
    } catch {
      console.error("Durable operation dispatch failed.");
    } finally {
      this.scheduleDispatch();
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearTimeout(this.timer);
    await this.dispatch;
    const { database, queue, mail, exportsQueue } = this.context;
    mail.close();
    this.context.notificationPublisher.disconnect();
    await Promise.all([queue.close(), exportsQueue.close()]).finally(() =>
      database.destroy(),
    );
  }
}

export function identityWorkerModule(
  env: NodeJS.ProcessEnv,
): DynamicModule | undefined {
  const runtime = readIdentityRuntime(env);
  if (!runtime) return undefined;
  return {
    module: IdentityWorkerModule,
    imports: [
      BullModule.forRoot({ connection: { host: runtime.redisHost } }),
      BullModule.registerQueue(
        { name: criticalQueueName },
        { name: ownerExportsQueueName },
      ),
    ],
    providers: [
      {
        provide: workerContext,
        useFactory: () => createWorkerContext(runtime, env),
      },
      IdentityDeliveryProcessor,
      OwnerExportProcessor,
      IdentityDispatch,
      RecoveryProtectionSweep,
      UploadCommitSweep,
      SeoSweep,
      {
        provide: UsageReportSweep,
        inject: [workerContext],
        useFactory: ({ database }: WorkerContext) =>
          new UsageReportSweep((now) =>
            refreshCustomerUsage(database.manager, now),
          ),
      },
    ],
  };
}

@Module({})
class IdentityWorkerModule {}
