import { generateKeyPair, randomUUID } from "crypto";
import { execFile } from "child_process";
import { constants } from "fs";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  rm,
  writeFile,
} from "fs/promises";
import path from "path";
import { promisify } from "util";
import { DataSource } from "typeorm";
import { lockCertificateDomain } from "./certificate-authorization";
import { installPurchasedCertificate } from "./certificate-install";
import { AllocationAuth } from "./subdomains";

const execute = promisify(execFile);
const keyPair = promisify(generateKeyPair);
type Ingress = {
  reload(): Promise<void>;
  verify(hostname: string, fingerprint: string): Promise<void>;
};

async function privateDirectory(root: string): Promise<string> {
  const stat = await lstat(root);
  if (
    !path.isAbsolute(root) ||
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    stat.mode & 0o077
  )
    throw new Error("Unsafe certificate storage");
  const directory = path.join(root, "orders");
  await mkdir(directory, { mode: 0o700 }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    },
  );
  const orderStat = await lstat(directory);
  if (
    !orderStat.isDirectory() ||
    orderStat.isSymbolicLink() ||
    orderStat.mode & 0o077
  )
    throw new Error("Unsafe certificate storage");
  return directory;
}

async function readPrivate(filename: string): Promise<string> {
  const file = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.mode & 0o077 || stat.size > 128 * 1024)
      throw new Error("Unsafe certificate storage");
    return await file.readFile("utf8");
  } finally {
    await file.close();
  }
}

async function durableCreate(filename: string, value: string): Promise<void> {
  const file = await open(
    filename,
    constants.O_CREAT |
      constants.O_EXCL |
      constants.O_WRONLY |
      constants.O_NOFOLLOW,
    0o600,
  );
  try {
    await file.writeFile(value);
    await file.sync();
  } finally {
    await file.close();
  }
  const directory = await open(path.dirname(filename), constants.O_RDONLY);
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

/** Local SSL.com contract fixture: the signer receives only the CSR, never the customer's key. */
async function syntheticIssue(
  csr: string,
  hostname: string,
  caFile: string,
  caKeyFile: string,
  directory: string,
  id: string,
): Promise<string> {
  const temporary = await mkdtemp(path.join(directory, ".issue-"));
  try {
    await writeFile(path.join(temporary, "request.pem"), csr, { mode: 0o600 });
    await writeFile(
      path.join(temporary, "extensions"),
      `subjectAltName=DNS:${hostname}\nextendedKeyUsage=serverAuth\n`,
      { mode: 0o600 },
    );
    await execute(
      "openssl",
      [
        "x509",
        "-req",
        "-in",
        path.join(temporary, "request.pem"),
        "-CA",
        caFile,
        "-CAkey",
        caKeyFile,
        "-set_serial",
        `0x${id.replace(/-/g, "")}`,
        "-days",
        "30",
        "-extfile",
        path.join(temporary, "extensions"),
        "-out",
        path.join(temporary, "certificate.pem"),
      ],
      { timeout: 10000, maxBuffer: 16384 },
    );
    return await readFile(path.join(temporary, "certificate.pem"), "utf8");
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export async function confirmSyntheticCertificateOrder(
  db: DataSource,
  auth: AllocationAuth,
  input: {
    domainId: string;
    requestKey: string;
    confirmed: boolean;
    product: string;
    priceMinor: number;
    currency: string;
  },
  options: {
    root: string;
    caFile: string;
    caKeyFile: string;
    ingress: Ingress;
  },
): Promise<{ id: string; state: string; providerReference: string }> {
  if (
    input.confirmed !== true ||
    input.product !== "basic_ssl" ||
    input.priceMinor !== 1000 ||
    input.currency !== "USD" ||
    !/^[a-f0-9]{32,64}$/.test(input.requestKey)
  )
    throw new Error("Invalid certificate order");
  const directory = await privateDirectory(options.root);
  const order = await db.transaction(async (m) => {
    const domain = await lockCertificateDomain(m, auth, input.domainId);
    const [owner] = await m.query(
      "SELECT account_id FROM domains WHERE id=$1",
      [domain.id],
    );
    let [row] = await m.query(
      "SELECT * FROM certificate_orders WHERE account_id=$1 AND request_key=$2 FOR UPDATE",
      [owner.account_id, input.requestKey],
    );
    if (
      row &&
      (String(row.domain_id) !== domain.id ||
        row.product !== input.product ||
        row.price_minor !== input.priceMinor ||
        row.currency !== input.currency)
    )
      throw new Error("Certificate order binding changed");
    if (!row) {
      const id = randomUUID();
      [row] = await m.query(
        "INSERT INTO certificate_orders(id,account_id,domain_id,request_key,provider,provider_mode,product,price_minor,currency,state,provider_reference) VALUES ($1,$2,$3,$4,'ssl.com','synthetic',$5,$6,$7,'Queued',$8) RETURNING *",
        [
          id,
          owner.account_id,
          domain.id,
          input.requestKey,
          input.product,
          input.priceMinor,
          input.currency,
          `synthetic-${id}`,
        ],
      );
    }
    return { ...row, hostname: domain.hostname };
  });
  if (order.state === "Complete")
    return {
      id: order.id,
      state: order.state,
      providerReference: order.provider_reference,
    };
  // Serialize retries for this synthetic order, including local issue/readback.
  const runner = db.createQueryRunner();
  await runner.connect();
  try {
    await runner.query("SELECT pg_advisory_lock(hashtextextended($1,15016))", [
      order.id,
    ]);
    try {
      const [current] = await runner.query(
        "SELECT * FROM certificate_orders WHERE id=$1",
        [order.id],
      );
      if (current.state === "Complete")
        return {
          id: order.id,
          state: current.state,
          providerReference: current.provider_reference,
        };
      const keyPath = path.join(directory, `${order.id}.key`);
      const certPath = path.join(directory, `${order.id}.pem`);
      let privateKey: string;
      try {
        privateKey = await readPrivate(keyPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        const pair = await keyPair("rsa", {
          modulusLength: 2048,
          publicKeyEncoding: { type: "spki", format: "pem" },
          privateKeyEncoding: { type: "pkcs8", format: "pem" },
        });
        privateKey = pair.privateKey;
        await durableCreate(keyPath, privateKey);
      }
      let certificate: string;
      try {
        certificate = await readPrivate(certPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        const temporary = await mkdtemp(path.join(directory, ".csr-"));
        try {
          await execute(
            "openssl",
            [
              "req",
              "-new",
              "-key",
              keyPath,
              "-subj",
              `/CN=${order.hostname}`,
              "-out",
              path.join(temporary, "request.pem"),
            ],
            { timeout: 10000, maxBuffer: 16384 },
          );
          const csr = await readFile(
            path.join(temporary, "request.pem"),
            "utf8",
          );
          await runner.query(
            "UPDATE certificate_orders SET state='Dispatched' WHERE id=$1 AND state='Queued'",
            [order.id],
          );
          certificate = await syntheticIssue(
            csr,
            order.hostname,
            options.caFile,
            options.caKeyFile,
            directory,
            order.id,
          );
          await durableCreate(certPath, certificate);
        } finally {
          await rm(temporary, { recursive: true, force: true });
        }
      }
      await runner.query(
        "UPDATE certificate_orders SET state='Dispatched' WHERE id=$1 AND state='Queued'",
        [order.id],
      );
      await installPurchasedCertificate(
        db,
        auth,
        input.domainId,
        { certificate, privateKey },
        options.root,
        options.ingress,
        options.caFile,
        order.id,
      );
      return {
        id: order.id,
        state: "Complete",
        providerReference: order.provider_reference,
      };
    } finally {
      await runner.query(
        "SELECT pg_advisory_unlock(hashtextextended($1,15016))",
        [order.id],
      );
    }
  } finally {
    await runner.release();
  }
}
