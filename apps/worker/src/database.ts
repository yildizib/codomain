import { identityPersistence } from "@codomain/identity/composition";
import { createLocalDataSource } from "@codomain/operations/composition";
import { communicationsPersistence } from "@codomain/communications/composition";

export function createWorkerDatabase(env: NodeJS.ProcessEnv) {
  return createLocalDataSource(env, [
    identityPersistence,
    communicationsPersistence,
  ]);
}
