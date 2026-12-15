import { identityPersistence } from "@codomain/identity/composition";
import { contentPersistence } from "@codomain/content/composition";
import { sitesPersistence } from "@codomain/sites/composition";
import { usagePersistence } from "@codomain/usage/composition";
import { createLocalDataSource } from "@codomain/operations/composition";
import { communicationsPersistence } from "@codomain/communications/composition";
import { publishingPersistence } from "@codomain/publishing/composition";

export function createWorkerDatabase(env: NodeJS.ProcessEnv) {
  return createLocalDataSource(env, [
    identityPersistence,
    communicationsPersistence,
    usagePersistence,
    sitesPersistence,
    contentPersistence,
    publishingPersistence,
  ]);
}
