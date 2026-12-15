import { SiteDraft1765756806200 } from "./infrastructure/1765756806200-site-draft.js";
import { siteDraft } from "./infrastructure/site-draft.js";

export {
  createEmptySiteDraft,
  deleteSiteDraft,
} from "./infrastructure/site-draft.js";

export const contentPersistence = {
  entities: [siteDraft],
  migrations: [SiteDraft1765756806200],
};
