import { randomUUID } from "crypto";
import { DataSource } from "typeorm";

export type SealedFile = {
  path: string;
  size: number;
  sha256: string;
  fileId: string;
};
export type JobClaim = {
  jobId: string;
  operationId: string;
  uploadId: string;
  leaseToken: string;
  files: Array<{ id: string; path: string; size: number; sha256: string }>;
};
export async function claimJob(
  db: DataSource,
  leaseSeconds: number,
): Promise<JobClaim | undefined> {
  if (
    !Number.isInteger(leaseSeconds) ||
    leaseSeconds < 1 ||
    leaseSeconds > 3600
  )
    throw new Error("Invalid lease duration");
  return db.transaction(async (manager) => {
    const [job] = await manager.query(
      "SELECT j.id,j.operation_id,o.upload_id,o.state AS operation_state FROM upload_jobs j JOIN upload_operations o ON o.id=j.operation_id WHERE ((j.state='Pending' AND o.state='Pending') OR (j.state='Processing' AND o.state='Scanning' AND j.lease_expires_at <= clock_timestamp())) ORDER BY j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1",
    );
    if (!job) return undefined;
    const token = randomUUID();
    await manager.query(
      "UPDATE upload_jobs SET state='Processing',lease_token=$1,lease_expires_at=clock_timestamp()+($2 * interval '1 second') WHERE id=$3",
      [token, leaseSeconds, job.id],
    );
    if (job.operation_state === "Pending") {
      await manager.query(
        "UPDATE upload_operations SET state='Scanning' WHERE id=$1",
        [job.operation_id],
      );
      await manager.query(
        "INSERT INTO operation_history(operation_id,previous_state,new_state,actor,source) VALUES ($1,'Pending','Scanning','worker','worker')",
        [job.operation_id],
      );
    }
    const files = await manager.query(
      "SELECT id,path,size,sha256 FROM upload_files WHERE upload_id=$1 ORDER BY path",
      [job.upload_id],
    );
    return {
      jobId: job.id,
      operationId: job.operation_id,
      uploadId: job.upload_id,
      leaseToken: token,
      files: files.map(
        (f: { id: string; path: string; size: string; sha256: string }) => ({
          ...f,
          size: Number(f.size),
        }),
      ),
    };
  });
}
export async function renewJob(
  db: DataSource,
  claim: JobClaim,
  leaseSeconds: number,
): Promise<boolean> {
  const rows = await db.query(
    "WITH changed AS (UPDATE upload_jobs SET lease_expires_at=clock_timestamp()+($1 * interval '1 second') WHERE id=$2 AND state='Processing' AND lease_token=$3 AND lease_expires_at>clock_timestamp() RETURNING id) SELECT id FROM changed",
    [leaseSeconds, claim.jobId, claim.leaseToken],
  );
  return rows.length === 1;
}
class LeaseLost extends Error {}
export async function completeJob(
  db: DataSource,
  claim: JobClaim,
  sealed: { storageKey: string; manifest: SealedFile[] },
): Promise<boolean> {
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
      sealed.storageKey,
    ) ||
    sealed.manifest.length !== claim.files.length ||
    claim.files.some(
      (f) =>
        !sealed.manifest.some(
          (s) =>
            s.fileId === f.id &&
            s.path === f.path &&
            s.size === f.size &&
            s.sha256 === f.sha256,
        ),
    )
  )
    throw new Error("Sealed manifest mismatch");
  try {
    return await db.transaction(async (manager) => {
      const [job] = await manager.query(
        "SELECT id FROM upload_jobs WHERE id=$1 AND operation_id=$2 AND state='Processing' AND lease_token=$3 AND lease_expires_at>clock_timestamp() FOR UPDATE",
        [claim.jobId, claim.operationId, claim.leaseToken],
      );
      if (!job) return false;
      await manager.query(
        "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,$2,$3)",
        [claim.operationId, sealed.storageKey, JSON.stringify(sealed.manifest)],
      );
      await manager.query(
        "UPDATE upload_operations SET state='Ready' WHERE id=$1 AND state='Scanning'",
        [claim.operationId],
      );
      await manager.query(
        "INSERT INTO operation_history(operation_id,previous_state,new_state,actor,source) VALUES ($1,'Scanning','Ready','worker','worker')",
        [claim.operationId],
      );
      const changed = await manager.query(
        "WITH changed AS (UPDATE upload_jobs SET state='Complete',lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND state='Processing' AND lease_token=$2 AND lease_expires_at>clock_timestamp() RETURNING id) SELECT id FROM changed",
        [job.id, claim.leaseToken],
      );
      if (!changed.length) throw new LeaseLost();
      return true;
    });
  } catch (error) {
    if (error instanceof LeaseLost) return false;
    throw error;
  }
}
export async function failJob(
  db: DataSource,
  claim: JobClaim,
): Promise<boolean> {
  try {
    return await db.transaction(async (manager) => {
      const [job] = await manager.query(
        "SELECT id FROM upload_jobs WHERE id=$1 AND operation_id=$2 AND state='Processing' AND lease_token=$3 AND lease_expires_at>clock_timestamp() FOR UPDATE",
        [claim.jobId, claim.operationId, claim.leaseToken],
      );
      if (!job) return false;
      await manager.query(
        "UPDATE upload_operations SET state='Failed' WHERE id=$1 AND state='Scanning'",
        [claim.operationId],
      );
      await manager.query(
        "INSERT INTO operation_history(operation_id,previous_state,new_state,actor,source) VALUES ($1,'Scanning','Failed','worker','worker')",
        [claim.operationId],
      );
      const changed = await manager.query(
        "WITH changed AS (UPDATE upload_jobs SET state='Failed',lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND state='Processing' AND lease_token=$2 AND lease_expires_at>clock_timestamp() RETURNING id) SELECT id FROM changed",
        [job.id, claim.leaseToken],
      );
      if (!changed.length) throw new LeaseLost();
      return true;
    });
  } catch (error) {
    if (error instanceof LeaseLost) return false;
    throw error;
  }
}
