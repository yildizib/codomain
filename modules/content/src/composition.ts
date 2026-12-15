import { SiteDraft1765756806200 } from "./infrastructure/1765756806200-site-draft.js";
import { DraftLeases1765756806560 } from "./infrastructure/1765756806560-draft-leases.js";
import { draftLeases } from "./infrastructure/draft-lease-schema.js";
import { siteDraft } from "./infrastructure/site-draft.js";

export { readDraftLeaseSeconds } from "./domain/draft-lease.js";
export {
  discardSiteDraftLease,
  invalidateTokenDraftLeases,
  PostgresDraftLeases,
} from "./infrastructure/postgres-draft-leases.js";
export {
  createEmptySiteDraft,
  deleteSiteDraft,
} from "./infrastructure/site-draft.js";

export const contentPersistence = {
  entities: [siteDraft, draftLeases],
  migrations: [SiteDraft1765756806200, DraftLeases1765756806560],
};
