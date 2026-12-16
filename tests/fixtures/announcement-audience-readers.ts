import type { AnnouncementAudienceReaders } from "../../modules/communications/src/infrastructure/announcement-audience";
import { readRetainedStorageUsage } from "../../modules/content/src/infrastructure/upload-storage-quote";
import {
  lastAnnouncementSignIn,
  listAnnouncementCandidates,
} from "../../modules/identity/src/infrastructure/announcement-recipients";
import { hasMcpSiteActivity } from "../../modules/operations/src/infrastructure/site-activity";
import { readAnnouncementSiteCounts } from "../../modules/sites/src/infrastructure/postgres-site-trash";
import { currentTrafficQuota } from "../../modules/usage/src/infrastructure/traffic-accounting";
import { readStorageLimits } from "../../modules/usage/src/infrastructure/storage-capacity";

export const announcementReaders: AnnouncementAudienceReaders = {
  listAnnouncementCandidates,
  lastAnnouncementSignIn,
  hasMcpSiteActivity,
  readAnnouncementSiteCounts,
  readRetainedStorageUsage,
  readStorageLimits,
  currentTrafficQuota,
};
