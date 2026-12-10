import { DataSource, EntityManager, QueryRunner } from "typeorm";
import { AllocationAuth } from "./subdomains";
import { lockCertificateDomain } from "./certificate-authorization";
import {
  selectCertificateBundle,
  storeCertificateBundle,
} from "./certificate-storage";
import { validateCertificate } from "./certificate-validation";

type Ingress = {
  reload(): Promise<void>;
  verify(hostname: string, fingerprint: string): Promise<void>;
};

async function locked<T>(
  db: DataSource,
  action: (runner: QueryRunner) => Promise<T>,
): Promise<T> {
  const runner = db.createQueryRunner();
  await runner.connect();
  try {
    await runner.query("SELECT pg_advisory_lock(15016001)");
    try {
      return await action(runner);
    } finally {
      await runner.query("SELECT pg_advisory_unlock(15016001)");
    }
  } finally {
    await runner.release();
  }
}

async function transaction<T>(
  runner: QueryRunner,
  work: (m: EntityManager) => Promise<T>,
): Promise<T> {
  await runner.startTransaction();
  try {
    const result = await work(runner.manager);
    await runner.commitTransaction();
    return result;
  } catch (error) {
    await runner.rollbackTransaction();
    throw error;
  }
}

async function lockSiteAndDomain(
  manager: EntityManager,
  id: string,
): Promise<void> {
  const [snapshot] = await manager.query(
    "SELECT account_id,site_id FROM domains WHERE id=$1",
    [id],
  );
  if (!snapshot) throw new Error("Certificate reconciliation failed");
  await manager.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [
    snapshot.account_id,
  ]);
  await manager.query("SELECT id FROM sites WHERE id=$1 FOR UPDATE", [
    snapshot.site_id,
  ]);
  await manager.query("SELECT id FROM domains WHERE id=$1 FOR UPDATE", [id]);
}

async function restorePrevious(
  runner: QueryRunner,
  root: string,
  ingress: Ingress,
  domainId: string,
): Promise<void> {
  const [operation] = await runner.query(
    `SELECT o.*,d.hostname,c.storage_key AS committed_key,c.fingerprint AS committed_fingerprint, (c.not_before<=clock_timestamp() AND c.not_after>clock_timestamp()) AS committed_valid FROM certificate_install_operations o JOIN domains d ON d.id=o.domain_id LEFT JOIN custom_certificates c ON c.domain_id=o.domain_id WHERE o.domain_id=$1`,
    [domainId],
  );
  if (
    !operation ||
    (operation.previous_storage_key || null) !==
      (operation.committed_key || null)
  )
    throw new Error("Certificate reconciliation failed");
  const discardExpired =
    !!operation.previous_storage_key && !operation.committed_valid;
  await selectCertificateBundle(
    root,
    domainId,
    discardExpired ? null : operation.previous_storage_key,
  );
  await ingress.reload();
  if (operation.previous_storage_key && !discardExpired)
    await ingress.verify(operation.hostname, operation.committed_fingerprint);
  await transaction(runner, async (m) => {
    await lockSiteAndDomain(m, domainId);
    if (discardExpired) {
      const removed = await m.query(
        "DELETE FROM custom_certificates WHERE domain_id=$1 AND storage_key=$2 AND (not_before>clock_timestamp() OR not_after<=clock_timestamp()) RETURNING domain_id",
        [domainId, operation.previous_storage_key],
      );
      if (!removed.length) throw new Error("Certificate reconciliation failed");
    }
    await m.query(
      "DELETE FROM certificate_install_operations WHERE domain_id=$1 AND storage_key=$2",
      [domainId, operation.storage_key],
    );
  });
}

async function installCertificate(
  db: DataSource,
  auth: AllocationAuth,
  domainId: string,
  input: { certificate: string; privateKey: string },
  root: string,
  ingress: Ingress,
  trustedCaFile?: string,
  orderId?: string,
): Promise<void> {
  const snapshot = await db.transaction((m) =>
    lockCertificateDomain(m, auth, domainId),
  );
  const validated = await validateCertificate(
    { ...input, hostname: snapshot.hostname },
    trustedCaFile,
  );
  const key = await storeCertificateBundle(
    root,
    input.certificate,
    input.privateKey,
  );
  await locked(db, async (runner) => {
    await transaction(runner, async (m) => {
      const domain = await lockCertificateDomain(m, auth, domainId);
      if (
        domain.hostname !== snapshot.hostname ||
        domain.siteId !== snapshot.siteId
      )
        throw new Error("Certificate preparation failed");
      const [previous] = await m.query(
        "SELECT storage_key FROM custom_certificates WHERE domain_id=$1",
        [domainId],
      );
      await m.query(
        "INSERT INTO certificate_install_operations(domain_id,previous_storage_key,storage_key,source,fingerprint,not_before,not_after,state) VALUES ($1,$2,$3,$4,$5,$6,$7,'Staged')",
        [
          domainId,
          previous?.storage_key || null,
          key,
          orderId ? "synthetic_purchase" : "customer",
          validated.fingerprint,
          validated.notBefore,
          validated.notAfter,
        ],
      );
    });
    try {
      await selectCertificateBundle(root, domainId, key);
      await ingress.reload();
      await ingress.verify(snapshot.hostname, validated.fingerprint);
      await transaction(runner, async (m) => {
        const domain = await lockCertificateDomain(m, auth, domainId);
        if (
          domain.hostname !== snapshot.hostname ||
          domain.siteId !== snapshot.siteId ||
          validated.notBefore.getTime() > Date.now() ||
          validated.notAfter.getTime() <= Date.now()
        )
          throw new Error("Certificate preparation failed");
        await m.query(
          "INSERT INTO custom_certificates(domain_id,source,storage_key,fingerprint,not_before,not_after,state) VALUES ($1,$2,$3,$4,$5,$6,'Ready') ON CONFLICT (domain_id) DO UPDATE SET source=EXCLUDED.source,storage_key=EXCLUDED.storage_key,fingerprint=EXCLUDED.fingerprint,not_before=EXCLUDED.not_before,not_after=EXCLUDED.not_after,state='Ready'",
          [
            domainId,
            orderId ? "synthetic_purchase" : "customer",
            key,
            validated.fingerprint,
            validated.notBefore,
            validated.notAfter,
          ],
        );
        if (orderId) {
          const result = await m.query(
            "UPDATE certificate_orders SET state='Complete',storage_key=$3 WHERE id=$1 AND domain_id=$2 AND state='Dispatched' RETURNING id",
            [orderId, domainId, key],
          );
          if (!result.length) throw new Error("Certificate order changed");
        }
        await m.query(
          "DELETE FROM certificate_install_operations WHERE domain_id=$1 AND storage_key=$2",
          [domainId, key],
        );
      });
    } catch {
      try {
        await restorePrevious(runner, root, ingress, domainId);
      } catch {
        /* Keep the durable operation for reconciliation. */
      }
      throw new Error("Certificate preparation failed");
    }
  });
}

export async function installCustomerCertificate(
  db: DataSource,
  auth: AllocationAuth,
  domainId: string,
  input: { certificate: string; privateKey: string },
  root: string,
  ingress: Ingress,
  trustedCaFile?: string,
): Promise<void> {
  return installCertificate(
    db,
    auth,
    domainId,
    input,
    root,
    ingress,
    trustedCaFile,
  );
}

export async function installPurchasedCertificate(
  db: DataSource,
  auth: AllocationAuth,
  domainId: string,
  input: { certificate: string; privateKey: string },
  root: string,
  ingress: Ingress,
  trustedCaFile: string,
  orderId: string,
): Promise<void> {
  return installCertificate(
    db,
    auth,
    domainId,
    input,
    root,
    ingress,
    trustedCaFile,
    orderId,
  );
}

export async function reconcileCertificateInstalls(
  db: DataSource,
  root: string,
  ingress: Ingress,
): Promise<void> {
  await locked(db, async (runner) => {
    const operations = await runner.query(
      "SELECT domain_id::text AS id FROM certificate_install_operations ORDER BY domain_id",
    );
    let failed = false;
    for (const operation of operations) {
      try {
        await restorePrevious(runner, root, ingress, operation.id);
      } catch {
        failed = true;
      }
    }
    const retirements = await runner.query(
      "SELECT domain_id::text AS id FROM certificate_retirements ORDER BY domain_id",
    );
    for (const retirement of retirements) {
      try {
        const [pending] = await runner.query(
          "SELECT 1 FROM certificate_install_operations WHERE domain_id=$1",
          [retirement.id],
        );
        if (pending) throw new Error("Certificate retirement blocked");
        const [domain] = await runner.query(
          "SELECT state FROM domains WHERE id=$1",
          [retirement.id],
        );
        if (!domain || domain.state !== "Removed")
          throw new Error("Certificate retirement failed");
        await selectCertificateBundle(root, retirement.id, null);
        await ingress.reload();
        await transaction(runner, async (m) => {
          await lockSiteAndDomain(m, retirement.id);
          const [removed] = await m.query(
            "SELECT state FROM domains WHERE id=$1",
            [retirement.id],
          );
          if (removed?.state !== "Removed")
            throw new Error("Certificate retirement failed");
          await m.query("DELETE FROM custom_certificates WHERE domain_id=$1", [
            retirement.id,
          ]);
          await m.query(
            "DELETE FROM certificate_retirements WHERE domain_id=$1",
            [retirement.id],
          );
        });
      } catch {
        failed = true;
      }
    }
    if (failed) throw new Error("Certificate reconciliation incomplete");
  });
}
