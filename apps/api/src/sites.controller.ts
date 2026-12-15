import type { IncomingMessage } from "node:http";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { restPrefix } from "@codomain/contracts/rest";
import { createSiteRoute, createSiteSchema } from "@codomain/contracts/sites";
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
    const runtime = this.runtime;
    if (!runtime) throw new ServiceUnavailableException();
    if (!isFromPanelOrigin(request, runtime.panelOrigin))
      throw new ForbiddenException();
    const token = readPanelSessionToken(request.headers.cookie);
    const active = token && (await runtime.verifiedOwner(token));
    if (!active) throw new UnauthorizedException();
    const csrf = request.headers["x-csrf-token"];
    if (
      typeof csrf !== "string" ||
      !runtime.sessions.matchesCsrf(active.session, csrf)
    )
      throw new ForbiddenException();
    const parsed = createSiteSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const result = await runtime.siteAllocation.create(
      { accountId: active.owner.id, channel: "panel" },
      {
        name: parsed.data.name,
        label: parsed.data.label,
        ...(parsed.data.description === undefined
          ? {}
          : { description: parsed.data.description }),
      },
    );
    if (result.status === "owner-ineligible") throw new UnauthorizedException();
    if (result.status !== "created") return result;
    const { label, ...created } = result;
    return { ...created, hostname: `${label}.${runtime.siteSuffix}` };
  }
}
