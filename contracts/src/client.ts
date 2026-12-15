import createClient, { type ClientOptions } from "openapi-fetch";
import type { paths } from "./generated/rest.js";

export function createRestClient(options?: ClientOptions) {
  return createClient<paths>(options);
}
