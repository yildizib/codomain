import { SiteDraft1765756806200 } from "./infrastructure/migrations/1765756806200-site-draft.js";
import { DraftSettings1765756806620 } from "./infrastructure/migrations/1765756806620-draft-settings.js";
import { DraftLeases1765756806560 } from "./infrastructure/migrations/1765756806560-draft-leases.js";
import { draftLeases } from "./infrastructure/draft-lease-schema.js";
import { siteDraft } from "./infrastructure/site-draft.js";
import { UploadAdmission1765756806570 } from "./infrastructure/migrations/1765756806570-upload-admission.js";
import { UploadPolicy1765756807030 } from "./infrastructure/migrations/1765756807030-upload-policy.js";
import { uploadPolicy } from "./infrastructure/upload-policy.js";
export {
  readUploadPolicy,
  resolveUploadPolicy,
  readContentLimit,
  deleteOwnerUploadPolicy,
  saveUploadLimit,
} from "./infrastructure/upload-policy.js";
import {
  fileReferences,
  uploadBlobPins,
  uploadSessions,
  verifiedBlobs,
} from "./infrastructure/upload-schema.js";

export {
  PostgresUploadAdmission,
  cancelUploadSession,
  pruneExpiredUploads,
  uploadSessionExists,
} from "./infrastructure/postgres-upload-admission.js";
export { readDraftLeaseSeconds } from "./domain/draft-lease.js";
export {
  discardSiteDraftLease,
  invalidateTokenDraftLeases,
  PostgresDraftLeases,
} from "./infrastructure/postgres-draft-leases.js";
export {
  createEmptySiteDraft,
  saveDraftRouting,
  deleteSiteDraft,
  readSiteDraft,
} from "./infrastructure/site-draft.js";

export const contentPersistence = {
  entities: [
    siteDraft,
    draftLeases,
    verifiedBlobs,
    fileReferences,
    uploadSessions,
    uploadBlobPins,
    uploadPolicy,
  ],
  migrations: [
    SiteDraft1765756806200,
    DraftLeases1765756806560,
    UploadAdmission1765756806570,
    DraftSettings1765756806620,
    UploadPolicy1765756807030,
  ],
};

export { PrivateUploadFiles } from "./infrastructure/private-upload-files.js";
export {
  removeUnreferencedRestoredFiles,
  verifyRestoredContent,
} from "./infrastructure/restore-content.js";
export { replaceScopedSiteContent } from "./infrastructure/restore-site-content.js";
export { replaceScopedVersionFiles } from "./infrastructure/restore-version-files.js";
export {
  deleteOwnerBlobRecords,
  readExportSnapshotFiles,
} from "./infrastructure/upload-schema.js";
export {
  listSnapshotPaths,
  readDraftFile,
} from "./infrastructure/upload-schema.js";
export {
  readDraftSnapshot,
  releaseSnapshotFiles,
  releaseSiteSnapshotFiles,
  resetSiteDraft,
  readStaticSnapshot,
  verifySnapshotAvailability,
} from "./infrastructure/draft-snapshot.js";
export { scanWithClamAv } from "./infrastructure/clamav.js";
export { readRetainedStorageUsage } from "./infrastructure/upload-storage-quote.js";
export { UploadTransfer } from "./infrastructure/upload-transfer.js";
export { verifyUploadFile } from "./infrastructure/verify-upload-file.js";
export {
  discardOrphanedUploadFiles,
  PostgresUploadCommit,
} from "./infrastructure/postgres-upload-commit.js";
