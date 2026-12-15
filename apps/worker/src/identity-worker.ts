import { BullModule, Processor, WorkerHost } from "@nestjs/bullmq";
import {
  Inject,
  Injectable,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
  type OnModuleInit,
} from "@nestjs/common";
import type { Job } from "bullmq";
import nodemailer from "nodemailer";
import {
  AccountLinkDeliveries,
  createAccountLinkCipher,
  readIdentityRuntime,
} from "@codomain/identity/composition";
import { dispatchPending } from "@codomain/operations";
import {
  BullMqCriticalQueue,
  criticalQueueName,
  PostgresCriticalJobs,
  type CriticalJobPayload,
} from "@codomain/operations/composition";
import { deliverAccountLink } from "./account-link-mail.js";
import { createWorkerDatabase } from "./database.js";

const workerContext = Symbol("Identity worker context");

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
  const queue = new BullMqCriticalQueue({ host: runtime.redisHost });
  return {
    database,
    queue,
    mail,
    sender,
    panelOrigin: runtime.panelOrigin,
    operations: new PostgresCriticalJobs(database),
    deliveries: new AccountLinkDeliveries(database, cipher.open),
  };
}

type WorkerContext = Awaited<ReturnType<typeof createWorkerContext>>;

@Processor(criticalQueueName)
class IdentityDeliveryProcessor extends WorkerHost {
  constructor(@Inject(workerContext) private readonly context: WorkerContext) {
    super();
  }

  async process(job: Job<CriticalJobPayload>) {
    const { operations, deliveries, mail, sender, panelOrigin } = this.context;
    try {
      return await deliverAccountLink(
        job.data.operationId,
        operations,
        deliveries,
        async (message) => {
          const result = await mail.sendMail({ from: sender, ...message });
          if (result.accepted.length !== 1)
            throw new Error("Account link mail was not accepted.");
        },
        panelOrigin,
        () => new Date(),
      );
    } catch {
      // BullMQ stores the failure message. SMTP responses can contain the destination address.
      throw new Error("Account link delivery failed.");
    }
  }
}

@Injectable()
class IdentityDispatch implements OnModuleInit, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private dispatch: Promise<void> | undefined;
  private stopping = false;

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
    const { operations, queue } = this.context;
    try {
      await dispatchPending(operations, queue, 20);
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
    const { database, queue, mail } = this.context;
    mail.close();
    await queue.close().finally(() => database.destroy());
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
      BullModule.registerQueue({ name: criticalQueueName }),
    ],
    providers: [
      {
        provide: workerContext,
        useFactory: () => createWorkerContext(runtime, env),
      },
      IdentityDeliveryProcessor,
      IdentityDispatch,
    ],
  };
}

@Module({})
class IdentityWorkerModule {}
