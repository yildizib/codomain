import type { IncomingMessage, ServerResponse } from "node:http";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import {
  beginOwnerDeletionSchema,
  confirmOwnerDeletionSchema,
  ownerActionChallengeSchema,
  ownerPrivacyRoutes,
  ownerPrivacyStatusSchema,
} from "@codomain/contracts/privacy";
import { restPrefix } from "@codomain/contracts/rest";
import type { AccountRuntime } from "./account-runtime.js";
import { accountRuntimeToken } from "./account.controller.js";
import { loginDetails } from "./customer-login-http.js";
import { PublicHttpException } from "./http-errors.js";
import {
  requireVerifiedPanelCsrf,
  requireVerifiedPanelOwner,
} from "./verified-panel-owner.js";

function reauthentication(
  active: Awaited<ReturnType<typeof requireVerifiedPanelOwner>>,
) {
  if (active.owner.passwordHash) return "password";
  const { authenticatedAt, authenticationMethod } = active.session;
  const now = Date.now();
  return authenticationMethod === "google" &&
    typeof authenticatedAt === "number" &&
    authenticatedAt <= now &&
    now - authenticatedAt < 5 * 60_000
    ? "verified-google"
    : "google";
}

@Controller(restPrefix)
export class OwnerPrivacyController {
  constructor(
    @Inject(accountRuntimeToken)
    private readonly runtime: AccountRuntime | null,
  ) {}

  @Get(ownerPrivacyRoutes.status)
  @Header("Cache-Control", "no-store")
  async status(@Req() request: IncomingMessage) {
    const active = await requireVerifiedPanelOwner(this.runtime, request);
    return ownerPrivacyStatusSchema.parse({
      deletionDueAt: active.owner.deletionDueAt?.toISOString() ?? null,
      reauthentication: reauthentication(active),
    });
  }

  @Post(ownerPrivacyRoutes.beginDeletion)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async begin(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const active = await requireVerifiedPanelCsrf(this.runtime, request);
    const input = beginOwnerDeletionSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const { session, owner, runtime, token } = active;
    const method = owner.passwordHash ? "password" : "google";
    const details = loginDetails(
      request,
      response,
      runtime.trustedProxy,
      method,
      false,
    );
    if (input.data.purpose === "schedule-deletion") {
      if (owner.deletionDueAt) throw new ConflictException();
      if (method === "password") {
        if (!input.data.password) throw new BadRequestException();
        const proof = await runtime.authentication.verifyCredentials(
          owner.email,
          input.data.password,
          details.ip,
        );
        if ("failure" in proof)
          await runtime.recordPasswordFailure(details, proof.failure);
        if (proof.status === "rate-limited") {
          response.setHeader("Retry-After", String(proof.retryAfter));
          throw new PublicHttpException("RATE_LIMITED", 429);
        }
        if (
          proof.status !== "verified" ||
          proof.account.id !== owner.id ||
          proof.account.sessionVersion !== session.sessionVersion
        )
          throw new UnauthorizedException();
      } else if (reauthentication(active) !== "verified-google") {
        throw new ForbiddenException();
      }
    }
    const challenge = await runtime.beginOwnerDeletion(
      {
        ...details,
        accountId: owner.id,
        credentialVersion: session.sessionVersion,
      },
      input.data.purpose,
      token,
    );
    if (challenge.status === "unavailable") throw new ConflictException();
    if (challenge.status === "cooldown") {
      response.setHeader(
        "Retry-After",
        String(
          Math.max(
            1,
            Math.ceil((challenge.retryAt.getTime() - Date.now()) / 1000),
          ),
        ),
      );
      throw new PublicHttpException("RATE_LIMITED", 429);
    }
    return ownerActionChallengeSchema.parse({
      id: challenge.id,
      expiresAt: challenge.expiresAt.toISOString(),
    });
  }

  @Post(ownerPrivacyRoutes.confirmDeletion)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async confirm(@Req() request: IncomingMessage, @Body() body: unknown) {
    const active = await requireVerifiedPanelCsrf(this.runtime, request);
    const input = confirmOwnerDeletionSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await active.runtime.confirmOwnerDeletion(
      {
        ...input.data,
        accountId: active.owner.id,
        credentialVersion: active.session.sessionVersion,
      },
      active.token,
    );
    if (result.status !== "verified") throw new UnauthorizedException();
    const deletion = result.result;
    if (deletion.status !== "scheduled" && deletion.status !== "cancelled")
      throw new ConflictException();
    return ownerPrivacyStatusSchema.parse({
      deletionDueAt:
        deletion.status === "scheduled" ? deletion.dueAt.toISOString() : null,
      reauthentication: reauthentication(active),
    });
  }
}
