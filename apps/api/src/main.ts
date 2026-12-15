import { startHttpProcess } from "@codomain/bootstrap";
import { createApiApplication } from "./api.module.js";

void startHttpProcess(createApiApplication, 3001).catch(() => {
  console.error("API startup failed.");
  process.exitCode = 1;
});
