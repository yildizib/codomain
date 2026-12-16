import type { IncomingMessage } from "node:http";
import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { z } from "zod";
import { isOwnerSuspended } from "@codomain/identity/composition";
import type { AccountRuntime } from "./account-runtime.js";
import { isFromPanelOrigin, readPanelSessionToken } from "./panel-request.js";

export async function requireVerifiedPanelOwner(
  runtime: AccountRuntime | null,
  request: IncomingMessage,
  requireOrigin = false,
) {
  if (!runtime) throw new ServiceUnavailableException();
  if (requireOrigin && !isFromPanelOrigin(request, runtime.panelOrigin))
    throw new ForbiddenException();
  const token = readPanelSessionToken(request.headers.cookie);
  if (!token) throw new UnauthorizedException();
  const active = await runtime.verifiedOwner(token);
  if (!active) throw new UnauthorizedException();
  return { runtime, token, ...active };
}

export async function requireVerifiedPanelCsrf(
  runtime: AccountRuntime | null,
  request: IncomingMessage,
) {
  const active = await requireVerifiedPanelOwner(runtime, request, true);
  const csrf = request.headers["x-csrf-token"];
  if (
    typeof csrf !== "string" ||
    !active.runtime.sessions.matchesCsrf(active.session, csrf)
  )
    throw new ForbiddenException();
  return active;
}

export async function requireVerifiedPanelWrite(
  runtime: AccountRuntime | null,
  request: IncomingMessage,
) {
  const active = await requireVerifiedPanelCsrf(runtime, request);
  if (active.owner.deletionDueAt || isOwnerSuspended(active.owner))
    throw new ForbiddenException();
  return active;
}

export async function requireVerifiedPanelMutation(
  runtime: AccountRuntime | null,
  request: IncomingMessage,
) {
  const active = await requireVerifiedPanelWrite(runtime, request);
  const key = z.uuid().safeParse(request.headers["idempotency-key"]);
  if (!key.success) throw new BadRequestException();
  return { ...active, key: key.data };
}
