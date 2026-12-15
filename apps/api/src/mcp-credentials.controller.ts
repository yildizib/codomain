import type { IncomingMessage } from "node:http";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
} from "@nestjs/common";
import {
  mcpCredentialCommandSchema,
  mcpCredentialsRoute,
} from "@codomain/contracts/mcp-credentials";
import { restPrefix } from "@codomain/contracts/rest";
import { mcpOperationsRoute } from "@codomain/contracts/mcp-sites";
import { accountRuntimeToken } from "./account.controller.js";
import type { AccountRuntime } from "./account-runtime.js";
import {
  requireVerifiedPanelMutation,
  requireVerifiedPanelOwner,
} from "./verified-panel-owner.js";

@Controller(restPrefix)
export class McpCredentialsController {
  constructor(
    @Inject(accountRuntimeToken)
    private readonly runtime: AccountRuntime | null,
  ) {}

  @Get(mcpCredentialsRoute)
  @Header("Cache-Control", "no-store")
  async list(@Req() request: IncomingMessage) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    return runtime.mcpCredentialManagement.list(owner.id);
  }

  @Get(mcpOperationsRoute)
  @Header("Cache-Control", "no-store")
  async listOperations(@Req() request: IncomingMessage) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    return runtime.mcpOperations(owner.id);
  }

  @Post(mcpCredentialsRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async change(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, owner, key } = await requireVerifiedPanelMutation(
      this.runtime,
      request,
    );
    const parsed = mcpCredentialCommandSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const result = await runtime.mcpCredentialManagement.change(
      owner.id,
      key,
      parsed.data,
    );
    if (result.status === "conflict") throw new ConflictException();
    return result.result;
  }
}
