import type { PostgresUploadAdmission } from "./postgres-upload-admission.js";
import type { PrivateUploadFiles } from "./private-upload-files.js";

type Actor = Parameters<PostgresUploadAdmission["inspect"]>[0];

export class UploadTransfer {
  constructor(
    private readonly admission: Pick<
      PostgresUploadAdmission,
      "inspect" | "start"
    >,
    private readonly files: PrivateUploadFiles,
    private readonly clock = () => Date.now(),
  ) {}

  async receive(
    actor: Actor,
    destination: { siteId: string; uploadId: string; sha256: string },
    bytes: AsyncIterable<Uint8Array>,
    signal: AbortSignal,
  ) {
    const { siteId, uploadId, sha256 } = destination;
    const current = await this.admission.inspect(actor, siteId, uploadId);
    if (current.status !== "available") return current;
    const file = current.upload.missing.find(
      (candidate) => candidate.sha256 === sha256,
    );
    if (!file) return { status: "not-found" } as const;
    const started = await this.admission.start(
      actor,
      siteId,
      uploadId,
      "transfer",
    );
    if (started.status !== "processing" || !started.deadline)
      return { status: "stale" } as const;
    const remaining = started.deadline.getTime() - this.clock();
    if (remaining <= 0) return { status: "stale" } as const;
    const deadline = AbortSignal.timeout(remaining);
    try {
      const staged = await this.files.stage(
        uploadId,
        file,
        bytes,
        AbortSignal.any([signal, deadline]),
      );
      const checked = await this.admission.inspect(actor, siteId, uploadId);
      if (checked.status === "available") return staged;
      await this.files.discardStaged(uploadId);
      return checked;
    } catch (error) {
      if (deadline.aborted) return { status: "stale" } as const;
      throw error;
    }
  }

  async resume(actor: Actor, siteId: string, uploadId: string) {
    const current = await this.admission.inspect(actor, siteId, uploadId);
    if (current.status !== "available") return current;
    const { expiresAt, missing, processingUntil } = current.upload;
    const remaining = await Promise.all(
      missing.map(async (file) =>
        (await this.files.hasStaged(uploadId, file.sha256)) ? null : file,
      ),
    );
    return {
      status: "available",
      expiresAt: expiresAt.toISOString(),
      processingUntil: processingUntil?.toISOString() ?? null,
      missing: remaining.filter((file) => file !== null),
    } as const;
  }

  async prepareCommit(actor: Actor, siteId: string, uploadId: string) {
    const current = await this.resume(actor, siteId, uploadId);
    if (current.status !== "available") return current;
    if (current.missing.length)
      return { status: "files-missing", missing: current.missing } as const;
    if (current.processingUntil === null) {
      const begun = await this.admission.start(
        actor,
        siteId,
        uploadId,
        "commit-without-transfer",
      );
      if (begun.status !== "processing") return begun;
    }
    return { status: "queued", siteId, uploadId } as const;
  }
}
