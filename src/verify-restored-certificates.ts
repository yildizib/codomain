import {
  createPrivateKey,
  createPublicKey,
  X509Certificate,
} from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { connect } from "node:tls";
import { DataSource } from "typeorm";
import { database } from "./database";

type Installed = {
  domain_id: string;
  hostname: string;
  storage_key: string;
  fingerprint: string;
  not_before: Date;
  not_after: Date;
  domain_state: string;
};

async function privateDirectory(filename: string) {
  const stat = await lstat(filename);
  if (!stat.isDirectory() || (stat.mode & 0o077) !== 0)
    throw new Error("Unsafe HTTPS directory");
}
async function privateFile(filename: string) {
  const stat = await lstat(filename);
  if (!stat.isFile() || (stat.mode & 0o077) !== 0)
    throw new Error("Unsafe HTTPS file");
  return readFile(filename);
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

type Order = {
  id: string;
  hostname: string;
  state: string;
  storage_key: string | null;
};
async function optionalPrivateFile(
  filename: string,
): Promise<Buffer | undefined> {
  try {
    return await privateFile(filename);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}
async function verifyOrders(db: DataSource, root: string, generations: string) {
  const orders: Order[] = await db.query(
    "SELECT o.id::text,o.state,o.storage_key::text,d.hostname FROM certificate_orders o JOIN domains d ON d.id=o.domain_id WHERE o.provider_mode='synthetic' ORDER BY o.id",
  );
  if (!orders.length) return;
  const directory = path.join(root, "orders");
  await privateDirectory(directory);
  for (const order of orders) {
    if (
      !uuid.test(order.id) ||
      !["Queued", "Dispatched", "Complete"].includes(order.state)
    )
      throw new Error("Invalid order metadata");
    const keyBytes = await optionalPrivateFile(
      path.join(directory, `${order.id}.key`),
    );
    const certBytes = await optionalPrivateFile(
      path.join(directory, `${order.id}.pem`),
    );
    if (
      (order.state === "Queued" && certBytes) ||
      (order.state !== "Complete" && order.storage_key)
    )
      throw new Error("Invalid order material state");
    if (!keyBytes && (order.state !== "Queued" || certBytes))
      throw new Error("Missing order key");
    const key = keyBytes && createPrivateKey(keyBytes);
    if (!certBytes) {
      if (order.state === "Complete")
        throw new Error("Missing order certificate");
      continue;
    }
    if (!key || !keyBytes) throw new Error("Missing order key");
    const cert = new X509Certificate(certBytes);
    if (
      !cert.checkHost(order.hostname, { subject: "never", wildcards: false }) ||
      !cert.publicKey
        .export({ type: "spki", format: "der" })
        .equals(createPublicKey(key).export({ type: "spki", format: "der" }))
    )
      throw new Error("Order certificate mismatch");
    if (order.state === "Complete") {
      if (!order.storage_key || !uuid.test(order.storage_key))
        throw new Error("Invalid order generation");
      const bundle = await privateFile(
        path.join(generations, `${order.storage_key}.pem`),
      );
      const expected = Buffer.from(
        `${certBytes.toString("utf8").trim()}\n${keyBytes.toString("utf8").trim()}\n`,
      );
      if (!bundle.equals(expected))
        throw new Error("Order generation mismatch");
    }
  }
}

// Call only after the database and HTTPS tree are restored privately and writers are stopped.
export async function verifyRestoredCertificates(
  db: DataSource,
  root: string,
): Promise<Installed[]> {
  if (
    (await db.query("SELECT 1 FROM certificate_install_operations LIMIT 1"))
      .length
  )
    throw new Error("Unresolved certificate installation");
  if ((await db.query("SELECT 1 FROM certificate_retirements LIMIT 1")).length)
    throw new Error("Unresolved certificate retirement");
  const rows: Installed[] = await db.query(
    "SELECT c.domain_id::text,d.hostname,c.storage_key::text,c.fingerprint,c.not_before,c.not_after,d.state AS domain_state FROM custom_certificates c JOIN domains d ON d.id=c.domain_id WHERE c.state='Ready' ORDER BY c.domain_id",
  );
  const generations = path.join(root, "generations");
  const selected = path.join(root, "selected");
  await privateDirectory(root);
  await privateDirectory(generations);
  await privateDirectory(selected);
  const expected = new Set(rows.map((row) => `${row.domain_id}.pem`));
  const actual = await readdir(selected);
  if (
    actual.length !== expected.size ||
    actual.some((name) => !expected.has(name))
  )
    throw new Error("Unexpected certificate selection");
  for (const row of rows) {
    if (
      row.domain_state === "Removed" ||
      !/^[1-9][0-9]*$/.test(row.domain_id) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
        row.storage_key,
      ) ||
      !/^[a-f0-9]{64}$/.test(row.fingerprint)
    )
      throw new Error("Invalid certificate metadata");
    const bundle = await privateFile(
      path.join(generations, `${row.storage_key}.pem`),
    );
    const installed = await privateFile(
      path.join(selected, `${row.domain_id}.pem`),
    );
    if (!bundle.equals(installed))
      throw new Error("Certificate selection mismatch");
    const cert = new X509Certificate(bundle);
    const key = createPrivateKey(bundle);
    if (
      cert.fingerprint256.replace(/:/g, "").toLowerCase() !== row.fingerprint ||
      !cert.publicKey
        .export({ type: "spki", format: "der" })
        .equals(createPublicKey(key).export({ type: "spki", format: "der" })) ||
      +new Date(cert.validFrom) !== +new Date(row.not_before) ||
      +new Date(cert.validTo) !== +new Date(row.not_after) ||
      !cert.checkHost(row.hostname, { subject: "never", wildcards: false })
    )
      throw new Error("Certificate metadata mismatch");
  }
  await verifyOrders(db, root, generations);
  return rows;
}

export async function verifyRestoredTls(
  rows: Installed[],
  host: string,
  port: number,
  ca: Buffer,
): Promise<void> {
  for (const row of rows)
    await new Promise<void>((resolve, reject) => {
      const socket = connect(
        { host, port, servername: row.hostname, ca, rejectUnauthorized: true },
        () => {
          const fingerprint = socket
            .getPeerCertificate()
            .fingerprint256?.replace(/:/g, "")
            .toLowerCase();
          socket.end();
          if (fingerprint !== row.fingerprint)
            reject(new Error("TLS fingerprint mismatch"));
          else resolve();
        },
      );
      socket.setTimeout(10000, () =>
        socket.destroy(new Error("TLS verification timed out")),
      );
      socket.once("error", reject);
    });
}

async function main() {
  if (process.argv.length !== 6 || !process.env.DATABASE_URL)
    throw new Error(
      "Usage: DATABASE_URL=... node build/verify-restored-certificates.js <https-custom-root> <tls-host> <tls-port> <ca-file>",
    );
  const port = Number(process.argv[4]);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid TLS port");
  const db = database();
  await db.initialize();
  try {
    const rows = await verifyRestoredCertificates(db, process.argv[2]);
    await verifyRestoredTls(
      rows,
      process.argv[3],
      port,
      await readFile(process.argv[5]),
    );
    console.log("Restored certificates and TLS verified");
  } finally {
    await db.destroy();
  }
}
if (require.main === module)
  main().catch(() => {
    console.error("Restored certificate verification failed");
    process.exitCode = 1;
  });
