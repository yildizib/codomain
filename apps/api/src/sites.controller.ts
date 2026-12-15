import type { IncomingMessage } from "node:http";
import {
  BadRequestException,
  Body,
  Controller,
  ConflictException,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
} from "@nestjs/common";
import { restPrefix } from "@codomain/contracts/rest";
import {
  createSiteRoute,
  createSiteSchema,
  siteLifecycleRoute,
  siteLifecycleSchema,
} from "@codomain/contracts/sites";
import { accountRuntimeToken } from "./account.controller.js";
import type { AccountRuntime } from "./account-runtime.js";
import {
  requireVerifiedPanelMutation,
  requireVerifiedPanelOwner,
} from "./verified-panel-owner.js";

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
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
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
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    return runtime.siteCatalog(owner.id);
  }

  @Post(siteLifecycleRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async change(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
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
}
