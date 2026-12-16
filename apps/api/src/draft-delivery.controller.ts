import { Controller, Get, Headers, Inject, Req, Res } from "@nestjs/common";
import type { IncomingMessage, ServerResponse } from "node:http";
import { accountRuntimeToken } from "./account.controller.js";
import type { AccountRuntime } from "./account-runtime.js";
import {
  relayCustomerDelivery,
  sendTemporaryUnavailability,
} from "./customer-delivery-relay.js";

@Controller("_delivery")
export class DraftDeliveryController {
  constructor(
    @Inject(accountRuntimeToken)
    private readonly account: AccountRuntime | null,
  ) {}

  @Get("customer")
  async customer(
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
  ) {
    await relayCustomerDelivery(
      request,
      response,
      this.account?.trafficDelivery,
    );
  }

  @Get("draft")
  async resolve(
    @Headers("x-codomain-draft-host") hostname: unknown,
    @Headers("x-codomain-draft-uri") uri: unknown,
    @Res() response: ServerResponse,
    @Headers("x-codomain-navigation") navigation?: unknown,
    @Headers("accept-language") acceptLanguage?: string,
  ) {
    const file =
      typeof hostname === "string" && typeof uri === "string"
        ? await this.account?.draftDelivery(hostname, uri, navigation === "1")
        : undefined;
    if (!file || file.kind === "indexing-disabled") {
      response.statusCode = 404;
      if (file) response.setHeader("X-Robots-Tag", "noindex, nofollow");
      response.setHeader("Content-Type", "text/plain; charset=utf-8");
      response.end("Not found\n");
      return;
    }
    if (file.kind === "unavailable") {
      sendTemporaryUnavailability(response, acceptLanguage);
      return;
    }
    if ("transferId" in file && typeof file.transferId === "string")
      response.setHeader("X-Codomain-Traffic-Transfer", file.transferId);
    if (file.kind === "redirect" || file.kind === "managed") {
      if ("noIndex" in file)
        response.setHeader("X-Robots-Tag", "noindex, nofollow");
      if (file.kind === "redirect") {
        response.setHeader("Cache-Control", file.cache);
        response.statusCode = file.status;
        response.setHeader("Location", file.location);
        response.end();
        return;
      }
      response.setHeader("Cache-Control", "no-cache");
      response.setHeader("Content-Type", file.type);
      response.statusCode = 200;
      response.end(file.body);
      return;
    }
    response.statusCode = 204;
    response.setHeader("X-Codomain-Draft-File", file.path);
    response.setHeader("X-Codomain-Draft-Type", file.type);
    response.setHeader("X-Codomain-Draft-Disposition", file.disposition);
    response.setHeader("X-Codomain-Draft-Etag", `"${file.path.slice(-64)}"`);
    response.setHeader("X-Codomain-Private-Cache", file.cache ?? "no-store");
    if ("live" in file) response.setHeader("X-Codomain-Draft-Live", "1");
    if (file.status === 404)
      response.setHeader("X-Codomain-Draft-Status", "404");
    if ("noIndex" in file)
      response.setHeader("X-Codomain-Draft-Robots", "noindex, nofollow");
    response.end();
  }
}
