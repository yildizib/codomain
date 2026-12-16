import type { IncomingMessage, ServerResponse } from "node:http";
import type { MaintenanceSurface } from "@codomain/contracts/maintenance";
import { maintenanceUnavailable } from "@codomain/operations/composition";
import { requestLanguage } from "./http-errors.js";
import type { AccountRuntime } from "./account-runtime.js";

export function maintenanceSurface(
  request: IncomingMessage,
): MaintenanceSurface | undefined {
  const path = request.url?.split("?", 1)[0]?.replace(/\/$/, "").toLowerCase();
  if (path === "/_maintenance/landing") return "landing";
  if (path === "/_maintenance/dashboard") return "dashboard";
  if (path === "/_delivery/customer" || path === "/_delivery/draft") {
    const host = request.headers["x-codomain-draft-host"];
    return typeof host === "string" && /^(draft-|pr-)/i.test(host)
      ? "draft-preview"
      : "live";
  }
  if (path === "/api/v1/account/register") return "registration";
  if (
    request.method === "POST" &&
    /^\/api\/v1\/sites\/[^/]+\/publication$/.test(path ?? "")
  )
    return "publishing";
  if (/^\/api\/v1\/(account|sites|mcp-credentials)(\/|$)/.test(path ?? ""))
    return "dashboard";
}

export async function applyHttpMaintenance(
  runtime: AccountRuntime | null,
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) {
  const surface = maintenanceSurface(request);
  const window = surface && (await runtime?.activeMaintenance?.(surface));
  if (window) {
    writeMaintenance(window, request, response);
  } else if (request.url?.startsWith("/_maintenance/")) {
    response.writeHead(204).end();
  } else next();
}

export function writeMaintenance(
  window: Parameters<typeof maintenanceUnavailable>[0],
  request: IncomingMessage,
  response: ServerResponse,
) {
  const { headers, body } = maintenanceUnavailable(
    window,
    requestLanguage(request.headers["accept-language"]),
  );
  response
    .writeHead(503, headers)
    .end(request.method === "HEAD" ? undefined : body);
}
