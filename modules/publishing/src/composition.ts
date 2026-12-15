import { DraftLinks1765756806600 } from "./infrastructure/1765756806600-draft-links.js";
import { draftLinks } from "./infrastructure/draft-links.js";

export {
  draftPathCandidates,
  draftUrl,
  parseDraftHostname,
} from "./domain/draft-delivery.js";
export {
  ensureDraftLink,
  readActiveDraftLink,
  revokeDraftLink,
  rotateDraftLink,
} from "./infrastructure/draft-links.js";

export const publishingPersistence = {
  entities: [draftLinks],
  migrations: [DraftLinks1765756806600],
};
