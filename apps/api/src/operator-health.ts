import { readFile, statfs } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import { connect } from "node:tls";
import { freemem, loadavg, totalmem } from "node:os";
import { scanWithClamAv } from "@codomain/content/composition";
import { operatorHealthSchema } from "@codomain/contracts/operator-health";
import {
  readCriticalJobHealth,
  type createLocalDataSource,
} from "@codomain/operations/composition";

export async function readOperatorHealth(
  database: ReturnType<typeof createLocalDataSource>,
  pingRedis: () => Promise<string>,
  verifySmtp: () => Promise<boolean>,
  storageDirectory: string,
  services?: {
    api: URL;
    mcp: URL;
    web: URL;
    gateway: URL;
    workerReady: () => Promise<boolean>;
    scanner: { host: string; port: number };
    certificateOrigin: URL;
    backupDirectory?: string;
  },
) {
  const observedAt = new Date();
  async function probe(run: () => Promise<boolean>) {
    const start = performance.now();
    try {
      return {
        status: (await run())
          ? ("available" as const)
          : ("unconfigured" as const),
        durationMs: performance.now() - start,
      };
    } catch {
      return {
        status: "unavailable" as const,
        durationMs: performance.now() - start,
      };
    }
  }
  async function describeEndpoint(endpoint: URL) {
    return probe(async () => {
      const response = await fetch(endpoint, {
        signal: AbortSignal.timeout(2000),
        redirect: "error",
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error("Service health endpoint failed.");
      return true;
    });
  }
  const [
    databaseState,
    redis,
    smtpConfiguration,
    disk,
    api,
    mcp,
    web,
    gateway,
    worker,
    scanner,
    certificateExpiresAt,
    lastSuccessfulBackupAt,
  ] = await Promise.all([
    probe(
      async () =>
        (await database.manager.getRepository("AdminAccount").count()) > 0,
    ),
    probe(async () => (await pingRedis()) === "PONG"),
    probe(verifySmtp),
    statfs(storageDirectory).then(
      ({ bsize, bavail, blocks }) => ({
        freeBytes: bsize * bavail,
        totalBytes: bsize * blocks,
      }),
      () => null,
    ),
    services && describeEndpoint(services.api),
    services && describeEndpoint(services.mcp),
    services && describeEndpoint(services.web),
    services && probe(() => checkGateway(services.gateway)),
    services &&
      probe(async () => {
        if (!(await services.workerReady()))
          throw new Error("Worker heartbeat is missing.");
        return true;
      }),
    services &&
      probe(async () => {
        const result = await scanWithClamAv(
          services.scanner,
          Buffer.from("Codomain scanner readiness"),
          AbortSignal.timeout(2000),
        );
        if (result !== "clean")
          throw new Error("Scanner readiness check failed.");
        return true;
      }),
    services && readCertificateExpiry(services.certificateOrigin),
    services && readBackupCompletion(services.backupDirectory, observedAt),
  ]);
  return operatorHealthSchema.parse({
    observedAt: observedAt.toISOString(),
    cpuLoad: loadavg(),
    memory: { freeBytes: freemem(), totalBytes: totalmem() },
    disk,
    database: databaseState,
    redis,
    smtpConfiguration,
    ...(services && {
      api,
      mcp,
      web,
      gateway,
      worker,
      scanner,
      certificateExpiresAt,
      lastSuccessfulBackupAt,
    }),
    jobs:
      databaseState.status === "available"
        ? await readCriticalJobHealth(database.manager)
        : null,
  });
}

function checkGateway(endpoint: URL): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const health = request(
      endpoint,
      {
        headers: { Host: "localhost" },
        signal: AbortSignal.timeout(2000),
      },
      (response) => {
        response.resume();
        if (response.statusCode === 204) resolve(true);
        else reject(new Error("Gateway health endpoint failed."));
      },
    );
    health.once("error", reject);
    health.end();
  });
}

async function readBackupCompletion(directory: string | undefined, now: Date) {
  if (!directory) return null;
  try {
    const marker = await readFile(
      join(directory, "last-successful-backup"),
      "utf8",
    );
    const completedAt = new Date(marker.trim());
    if (Number.isNaN(completedAt.getTime()) || completedAt > now) return null;
    const timestamp = completedAt.toISOString();
    return timestamp === marker.trim() ? timestamp : null;
  } catch {
    return null;
  }
}

function readCertificateExpiry(origin: URL): Promise<string | null> {
  if (origin.protocol !== "https:") return Promise.resolve(null);
  return new Promise((complete) => {
    const socket = connect({
      host: origin.hostname,
      port: Number(origin.port || "443"),
      servername: origin.hostname,
      // Inspect the presented certificate even when expired or signed by a local CA.
      // The probe exchanges no application data or credentials.
      rejectUnauthorized: false,
    });
    function finish(value: string | null) {
      socket.destroy();
      complete(value);
    }
    socket.setTimeout(2000, () => finish(null));
    socket.once("error", () => finish(null));
    socket.once("secureConnect", () => {
      const expiry = Date.parse(socket.getPeerCertificate().valid_to ?? "");
      finish(Number.isNaN(expiry) ? null : new Date(expiry).toISOString());
    });
  });
}
