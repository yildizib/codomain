import { Controller, Get, Headers, Inject, Res } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import { accountRuntimeToken } from "./account.controller.js";
import type { AccountRuntime } from "./account-runtime.js";

@Controller("_delivery")
export class DraftDeliveryController {
  constructor(
    @Inject(accountRuntimeToken)
    private readonly account: AccountRuntime | null,
  ) {}

  @Get("draft")
  async resolve(
    @Headers("x-codomain-draft-host") hostname: unknown,
    @Headers("x-codomain-draft-uri") uri: unknown,
    @Res() response: ServerResponse,
  ) {
    const file =
      typeof hostname === "string" && typeof uri === "string"
        ? await this.account?.draftDelivery(hostname, uri)
        : undefined;
    if (!file) {
      response.statusCode = 404;
      response.setHeader("Content-Type", "text/plain; charset=utf-8");
      response.end("Not found\n");
      return;
    }
    response.statusCode = 204;
    response.setHeader("X-Codomain-Draft-File", file.path);
    response.setHeader("X-Codomain-Draft-Type", file.type);
    response.setHeader("X-Codomain-Draft-Disposition", file.disposition);
    response.setHeader("X-Codomain-Private-Cache", file.cache ?? "no-store");
    response.end();
  }
}
