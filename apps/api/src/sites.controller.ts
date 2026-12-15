import type { IncomingMessage } from "node:http";
import {
  BadRequestException,
  Body,
  Controller,
  ConflictException,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { restPrefix } from "@codomain/contracts/rest";
import {
  createSiteRoute,
  createSiteSchema,
  siteLifecycleRoute,
  siteLifecycleSchema,
  siteRequestKeySchema,
} from "@codomain/contracts/sites";
import { accountRuntimeToken } from "./account.controller.js";
import type { AccountRuntime } from "./account-runtime.js";
import { isFromPanelOrigin, readPanelSessionToken } from "./panel-request.js";

@Controller(restPrefix)
export class SitesController {
  constructor(
    @Inject(accountRuntimeToken)
    private readonly runtime: AccountRuntime | null,
  ) {}

  @Post(createSiteRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async create(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, owner, key } = await this.mutation(request);
    const parsed = createSiteSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const result = await runtime.createSite(owner.id, key, {
      name: parsed.data.name,
      label: parsed.data.label,
      ...(parsed.data.description === undefined
        ? {}
        : { description: parsed.data.description }),
    });
    if (result.status === "conflict") throw new ConflictException();
    return result.result;
  }

  @Get(siteLifecycleRoute)
  @Header("Cache-Control", "no-store")
  async list(@Req() request: IncomingMessage) {
    const { runtime, owner } = await this.owner(request, false);
    return runtime.siteCatalog(owner.id);
  }

  @Post(siteLifecycleRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async change(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, owner, key } = await this.mutation(request);
    const parsed = siteLifecycleSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const result = await runtime.changeSiteLifecycle(
      owner.id,
      key,
      parsed.data,
    );
    if (result.status === "conflict") throw new ConflictException();
    return result.result;
  }

  private async owner(request: IncomingMessage, requireOrigin: boolean) {
    const runtime = this.runtime;
    if (!runtime) throw new ServiceUnavailableException();
    if (requireOrigin && !isFromPanelOrigin(request, runtime.panelOrigin))
      throw new ForbiddenException();
    const token = readPanelSessionToken(request.headers.cookie);
    const active = token && (await runtime.verifiedOwner(token));
    if (!active) throw new UnauthorizedException();
    return { runtime, ...active };
  }

  private async mutation(request: IncomingMessage) {
    const { runtime, session, owner } = await this.owner(request, true);
    const csrf = request.headers["x-csrf-token"];
    if (
      typeof csrf !== "string" ||
      !runtime.sessions.matchesCsrf(session, csrf)
    )
      throw new ForbiddenException();
    const key = siteRequestKeySchema.safeParse(
      request.headers["idempotency-key"],
    );
    if (!key.success) throw new BadRequestException();
    return { runtime, owner, key: key.data };
  }
}
