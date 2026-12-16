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
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
  UnauthorizedException,
} from "@nestjs/common";
import {
  beginOwnerDeletionSchema,
  confirmOwnerDeletionSchema,
  ownerActionChallengeSchema,
  ownerExportCodeSchema,
  ownerExportRequestSchema,
  ownerExportSchema,
  ownerExportsSchema,
  ownerPrivacyRoutes,
  ownerPrivacyStatusSchema,
} from "@codomain/contracts/privacy";
import { restPrefix } from "@codomain/contracts/rest";
import { isOwnerSuspended } from "@codomain/identity/composition";
import { z } from "zod";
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

function rateLimited(response: ServerResponse, retryAt: Date): never {
  response.setHeader(
    "Retry-After",
    String(Math.max(1, Math.ceil((retryAt.getTime() - Date.now()) / 1000))),
  );
  throw new PublicHttpException("RATE_LIMITED", 429);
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
      suspended: isOwnerSuspended(active.owner),
      administratorDeletion: active.owner.administratorDeletion === true,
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
    if (input.data.purpose === "cancel-deletion" && owner.administratorDeletion)
      throw new ForbiddenException();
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
    const challenge = await runtime.beginOwnerAction(
      {
        ...details,
        accountId: owner.id,
        credentialVersion: session.sessionVersion,
      },
      input.data.purpose,
      token,
    );
    if (challenge.status === "unavailable") throw new ConflictException();
    if (challenge.status === "cooldown")
      rateLimited(response, challenge.retryAt);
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
      suspended: isOwnerSuspended(active.owner),
      administratorDeletion: false,
      reauthentication: reauthentication(active),
    });
  }

  @Get(ownerPrivacyRoutes.exports)
  @Header("Cache-Control", "no-store")
  async exports(@Req() request: IncomingMessage) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    return ownerExportsSchema.parse(
      await runtime.listOwnerExports(owner.id, owner.deletionDueAt),
    );
  }

  @Post(ownerPrivacyRoutes.beginExport)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async beginExport(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const { runtime, owner, session, token } = await requireVerifiedPanelCsrf(
      this.runtime,
      request,
    );
    if (!ownerExportRequestSchema.safeParse(body).success)
      throw new BadRequestException();
    const details = loginDetails(
      request,
      response,
      runtime.trustedProxy,
      owner.passwordHash ? "password" : "google",
      false,
    );
    const challenge = await runtime.beginOwnerAction(
      {
        ...details,
        accountId: owner.id,
        credentialVersion: session.sessionVersion,
      },
      "export",
      token,
    );
    if (challenge.status === "unavailable") throw new ConflictException();
    if (challenge.status === "cooldown")
      rateLimited(response, challenge.retryAt);
    return ownerActionChallengeSchema.parse({
      id: challenge.id,
      expiresAt: challenge.expiresAt.toISOString(),
    });
  }

  @Post(ownerPrivacyRoutes.confirmExport)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async confirmExport(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const { runtime, owner, session, token } = await requireVerifiedPanelCsrf(
      this.runtime,
      request,
    );
    const input = ownerExportCodeSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const confirmation = await runtime.confirmOwnerExport(
      {
        ...input.data,
        accountId: owner.id,
        credentialVersion: session.sessionVersion,
      },
      token,
    );
    if (confirmation.status !== "verified") throw new UnauthorizedException();
    const result = confirmation.result;
    if (result.status === "cooldown") rateLimited(response, result.retryAt);
    if (result.status === "restricted") throw new ForbiddenException();
    return ownerExportSchema.parse({
      ...result,
      requestedAt: result.requestedAt.toISOString(),
      expiresAt: null,
    });
  }

  @Get(ownerPrivacyRoutes.downloadExport)
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async download(@Req() request: IncomingMessage, @Param("id") id: string) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    if (!z.uuid().safeParse(id).success) throw new NotFoundException();
    const file = await runtime.openOwnerExport(owner.id, id);
    if (!file) throw new NotFoundException();
    const remaining = file.expiresAt.getTime() - Date.now();
    if (remaining <= 0) {
      await file.handle.close();
      throw new NotFoundException();
    }
    return new StreamableFile(
      file.handle.createReadStream({ signal: AbortSignal.timeout(remaining) }),
      {
        type: "application/zip",
        disposition: 'attachment; filename="codomain-export.zip"',
        length: file.size,
      },
    );
  }
}
