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
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { restPrefix } from "@codomain/contracts/rest";
import {
  draftRoutingRoute,
  draftRoutingSchema,
} from "@codomain/contracts/mcp-sites";
import { seoRequestSchema, siteSeoRoute } from "@codomain/contracts/seo";
import {
  createSiteRoute,
  createSiteSchema,
  draftResetSchema,
  releaseDraftLeaseSchema,
  publicationSchema,
  sitePublicationRoute,
  siteDraftLeaseRoute,
  siteDraftResetRoute,
  siteLifecycleRoute,
  siteLifecycleSchema,
  siteIndexingRoute,
  siteIndexingSchema,
  siteVersionsRoute,
  storageUseRoute,
  usageReportQuerySchema,
  usageReportRoute,
  usageReportSchema,
  versionLifecycleSchema,
} from "@codomain/contracts/sites";
import { z } from "zod";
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
  @Get(usageReportRoute)
  @Header("Cache-Control", "no-store")
  async usageReport(@Query() query: unknown, @Req() request: IncomingMessage) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    const selection = usageReportQuerySchema.safeParse(query);
    if (!selection.success) throw new BadRequestException();
    const report = await runtime.usageReport(owner.id, selection.data);
    if (!report) throw new NotFoundException();
    return usageReportSchema.parse(report);
  }

  @Get(storageUseRoute)
  @Header("Cache-Control", "no-store")
  async storageUse(@Req() request: IncomingMessage) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    return runtime.storageUse(owner.id);
  }

  @Get(draftRoutingRoute)
  @Header("Cache-Control", "no-store")
  async draftRouting(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
  ) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    if (!z.uuid().safeParse(siteId).success) throw new BadRequestException();
    const result = await runtime.readDraftRouting(owner.id, siteId);
    if (!result) throw new NotFoundException();
    return result;
  }
  @Post(draftRoutingRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async changeDraftRouting(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
    @Body() body: unknown,
  ) {
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
    if (!z.uuid().safeParse(siteId).success) throw new BadRequestException();
    const parsed = draftRoutingSchema.safeParse(body);
    if (!parsed.success) {
      if (parsed.error.issues.some(({ path }) => path[0] === "settings"))
        return { status: "invalid-redirects" };
      throw new BadRequestException();
    }
    const result = await runtime.updateDraftRouting(
      owner.id,
      siteId,
      key,
      parsed.data,
    );
    if (result.status === "conflict") throw new ConflictException();
    if (result.result.status === "not-found") throw new NotFoundException();
    return result.result;
  }
  @Get(siteIndexingRoute)
  @Header("Cache-Control", "no-store")
  async indexing(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
  ) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    if (!z.uuid().safeParse(siteId).success) throw new BadRequestException();
    const result = await runtime.readSiteIndexing(owner.id, siteId);
    if (!result) throw new NotFoundException();
    return result;
  }
  @Post(siteIndexingRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async changeIndexing(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
    @Body() body: unknown,
  ) {
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
    const parsed = siteIndexingSchema.safeParse(body);
    if (!parsed.success || !z.uuid().safeParse(siteId).success)
      throw new BadRequestException();
    const result = await runtime.updateSiteIndexing(
      owner.id,
      siteId,
      key,
      parsed.data.enabled,
    );
    if (result.status === "conflict") throw new ConflictException();
    if ("status" in result.result) throw new NotFoundException();
    return result.result;
  }
  @Get(siteSeoRoute)
  @Header("Cache-Control", "no-store")
  async seoReport(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
    @Param("versionId") versionId: string,
  ) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    if (
      !z.uuid().safeParse(siteId).success ||
      !z.uuid().safeParse(versionId).success
    )
      throw new BadRequestException();
    const report = await runtime.siteSeoReport(owner.id, siteId, versionId);
    if (!report) throw new NotFoundException();
    return report;
  }
  @Post(siteSeoRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async analyzeSeo(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
    @Param("versionId") versionId: string,
    @Body() body: unknown,
  ) {
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
    if (
      !seoRequestSchema.safeParse(body).success ||
      !z.uuid().safeParse(siteId).success ||
      !z.uuid().safeParse(versionId).success
    )
      throw new BadRequestException();
    const result = await runtime.analyzeSiteSeo(
      owner.id,
      siteId,
      versionId,
      key,
    );
    if (result.status === "conflict") throw new ConflictException();
    if (result.result.status === "not-found") throw new NotFoundException();
    return result.result;
  }
  @Get(siteVersionsRoute)
  @Header("Cache-Control", "no-store")
  async versions(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
  ) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    if (!z.uuid().safeParse(siteId).success) throw new BadRequestException();
    const versions = await runtime.siteVersions(owner.id, siteId);
    if (!versions) throw new NotFoundException();
    return versions;
  }

  @Post(siteVersionsRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async changeVersion(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
    @Body() body: unknown,
  ) {
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
    const parsed = versionLifecycleSchema.safeParse(body);
    if (!parsed.success || !z.uuid().safeParse(siteId).success)
      throw new BadRequestException();
    const result = await runtime.versionLifecycle(
      owner.id,
      siteId,
      key,
      parsed.data,
    );
    if (result.status === "conflict") throw new ConflictException();
    if (result.result.status === "not-found") throw new NotFoundException();
    return result.result;
  }

  @Post(sitePublicationRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async publication(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
    @Body() body: unknown,
  ) {
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
    const parsed = publicationSchema.safeParse(body);
    if (!parsed.success || !z.uuid().safeParse(siteId).success)
      throw new BadRequestException();
    const result = await runtime.updatePublication(
      owner.id,
      siteId,
      key,
      parsed.data,
    );
    if (result.status === "conflict") throw new ConflictException();
    if (result.result.status === "not-found") throw new NotFoundException();
    return result.result;
  }
  @Post(siteDraftResetRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async resetDraft(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
    @Body() body: unknown,
  ) {
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
    const parsed = draftResetSchema.safeParse(body);
    if (!parsed.success || !z.uuid().safeParse(siteId).success)
      throw new BadRequestException();
    const result = await runtime.resetDraft(owner.id, siteId, key, parsed.data);
    if (result.status === "conflict") throw new ConflictException();
    if (result.result.status === "not-found") throw new NotFoundException();
    return result.result;
  }

  @Get(siteDraftLeaseRoute)
  @Header("Cache-Control", "no-store")
  async draftLease(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
  ) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    if (!z.uuid().safeParse(siteId).success) throw new BadRequestException();
    const result = await runtime.readDraftLease(owner.id, siteId);
    if (result.status === "not-found") throw new NotFoundException();
    return result;
  }

  @Post(siteDraftLeaseRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async forceReleaseDraftLease(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
    @Body() body: unknown,
  ) {
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
    const parsed = releaseDraftLeaseSchema.safeParse(body);
    if (!parsed.success || !z.uuid().safeParse(siteId).success)
      throw new BadRequestException();
    const result = await runtime.releaseDraftLease(
      owner.id,
      siteId,
      key,
      parsed.data,
    );
    if (result.status === "conflict") throw new ConflictException();
    if (result.result.status === "not-found") throw new NotFoundException();
    return result.result;
  }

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
