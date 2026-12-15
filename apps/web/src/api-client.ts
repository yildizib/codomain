import { createRestClient } from "@codomain/contracts";

export function createPanelApi(baseUrl = "") {
  return createRestClient({
    baseUrl,
    credentials: "same-origin",
  });
}
